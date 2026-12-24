// 27 OS: the macOS host.
//
// A window with a WKWebView that loads Resources/web/index.html, an item in the menu bar, notifications, and the bridge
// "host" (WKScriptMessageHandlerWithReply). The page never touches the disk or the network: it posts {op: "...", ...}.
//
//   load, save                 <key>.json in the data folder, written atomically, with a .bak copy
//   backup, listBackups, readBackup
//                              daily copies of state, food and gym in backups/, the last 14 of each
//   notify                     a notification; actions (open | done | open-task | yes | no) become its buttons
//   panel                      the floating «Adesso» panel: view {...} shows it, null hides it
//   status, menu               title and items of the menu bar icon; status also takes the hint of the capture panel
//   hotkey                     the global shortcut of the capture panel
//   vaultRoot, vaultPick, vaultRead, vaultWrite
//                              Markdown notes inside the vault folder; until one is chosen the vault is off
//   sound                      plays Resources/web/sounds/<name>.mp3 (volume 0..1), answers {ok, ms} with its length
//   login, reveal, show, ready, openFolder
//   garminLoad, garminAgent, garminKick, agendaLoad, agendaAgent, agendaKick, mailAgent, mailUnlink
//                              the files written by the Python scripts, and the LaunchAgents that run them
//   calendarCreate             agenda/calendar_write.py
//   calendarAuth, mailAuth     the Google authorisation scripts, in Terminal
//   stravaDays, stravaRun, stravaAuth
//                              the Strava Worker (strava.json)
//   phoneStatus, phoneKey, phoneSetup, phoneReset, phoneSync, phoneNotify, phonePlan, phonePull, phoneAck, phoneWhen,
//   phoneReview                the phone Worker (phone.json)
//   foodsBase, offSearch, offBarcode
//                              the bundled foods, Open Food Facts
//   localModel                 Apple's on-device model
//   llmExtract                 an OpenAI-compatible server (llm.json), off until it is configured
//
// Settings and secrets are in ~/.config/os27. A secret is read here and used for its own request: it is never logged and
// never part of an error. The page only gets the key that encrypts the phone data and, for the QR code, the pairing link.
// Network: the addresses in those files and Open Food Facts, nothing else.
import Cocoa
import WebKit
import UserNotifications
import Carbon
#if canImport(FoundationModels)
import FoundationModels
#endif

let appName = "27 OS"

// The data folder, created the first time it is used.
enum AppFolder {
    static let data: URL = {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        let dir = base.appendingPathComponent("OS27", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }()
}
var dataDir: URL { AppFolder.data }

func safeKey(_ k: String) -> String? {
    let ok = k.range(of: "^[A-Za-z0-9_-]{1,64}$", options: .regularExpression) != nil
    return ok ? k : nil
}

// A missing file is nil. A file that is there but cannot be read answers "unreadable", so the page does not take it for
// "no data" and overwrite it; its bytes are first copied to <key>-illeggibile.json.
enum DataFile {
    static func load(_ k: String, bak: Bool, data: URL = dataDir) -> (text: String?, error: String?) {
        let f = data.appendingPathComponent(bak ? "\(k).bak.json" : "\(k).json")
        guard FileManager.default.fileExists(atPath: f.path) else { return (nil, nil) }
        if let d = try? Data(contentsOf: f), let t = String(data: d, encoding: .utf8) { return (t, nil) }
        if !bak {
            let aside = data.appendingPathComponent("\(k)-illeggibile.json")
            try? FileManager.default.removeItem(at: aside)
            try? FileManager.default.copyItem(at: f, to: aside)
        }
        return (nil, "unreadable")
    }

    static func save(_ k: String, _ v: String, data: URL = dataDir, today: String = Day.today()) throws {
        let fm = FileManager.default
        let f = data.appendingPathComponent("\(k).json"), bak = data.appendingPathComponent("\(k).bak.json")
        if fm.fileExists(atPath: f.path) {
            // A damaged gym.json is put aside instead of replacing the good .bak copy.
            if k == "gym" && !isObject(f) {
                let aside = data.appendingPathComponent("\(k)-illeggibile.json")
                let bytes = try Data(contentsOf: f)
                try bytes.write(to: aside, options: .atomic)
            } else {
                try? fm.removeItem(at: bak)
                try? fm.copyItem(at: f, to: bak)
            }
        }
        try v.write(to: f, atomically: true, encoding: .utf8)
        if Backups.isKind(k) { Backups.afterSave(text: v, data: data, today: today, kind: k) }
    }
    static func isObject(_ f: URL) -> Bool {
        guard let d = try? Data(contentsOf: f) else { return false }
        return (try? JSONSerialization.jsonObject(with: d)) is [String: Any]
    }
}

// The Obsidian vault: only .md files, only relative paths without "..", only inside the chosen folder.
enum Vault {
    static let defaultsKey = "vaultRoot"
    static var defaults: UserDefaults? = .standard // nil: the folder stays in memory
    static var memory = ""
    // Empty until a folder is chosen: the vault is off.
    static var root: String {
        get { defaults.map { $0.string(forKey: defaultsKey) ?? "" } ?? memory }
        set { if let d = defaults { d.set(newValue, forKey: defaultsKey) } else { memory = newValue } }
    }
    static var rootExists: Bool {
        let root = Vault.root
        var isDir: ObjCBool = false
        return root.hasPrefix("/") && FileManager.default.fileExists(atPath: root, isDirectory: &isDir) && isDir.boolValue
    }
    static func resolve(_ rel: String, root: String = Vault.root) -> URL? {
        guard root.hasPrefix("/") else { return nil }
        if rel.isEmpty || rel.count > 512 || rel.hasPrefix("/") || rel.hasPrefix("~") || rel.contains("\\") || rel.contains("\0") { return nil }
        for part in rel.split(separator: "/", omittingEmptySubsequences: false) {
            if part.isEmpty || part == "." || part == ".." || part.hasPrefix(".") { return nil }
        }
        guard rel.lowercased().hasSuffix(".md") else { return nil }
        let base = URL(fileURLWithPath: root, isDirectory: true).standardizedFileURL.resolvingSymlinksInPath()
        let url = base.appendingPathComponent(rel).standardizedFileURL
        guard url.path.hasPrefix(base.path + "/") else { return nil }
        guard noSymlinkEscape(url, base: base) else { return nil }
        return url
    }

    // A symbolic link inside the vault must not lead out of it.
    static func noSymlinkEscape(_ url: URL, base: URL) -> Bool {
        let fm = FileManager.default
        var cur = base
        for comp in url.path.dropFirst(base.path.count + 1).split(separator: "/") {
            cur = cur.appendingPathComponent(String(comp))
            guard let attrs = try? fm.attributesOfItem(atPath: cur.path) else { return true } // the rest does not exist yet
            if attrs[.type] as? FileAttributeType == .typeSymbolicLink {
                let real = cur.resolvingSymlinksInPath().standardizedFileURL.path
                guard fm.fileExists(atPath: real), real.hasPrefix(base.path + "/") else { return false }
            }
        }
        return true
    }
}

// Swift string -> JavaScript string literal.
func jsString(_ s: String) -> String {
    guard let data = try? JSONSerialization.data(withJSONObject: [s]),
          let arr = String(data: data, encoding: .utf8) else { return "\"\"" }
    return String(arr.dropFirst().dropLast()) // ["x"] -> "x"
}

// ~/.config/os27: settings and secrets, only read here.
enum ConfigFile {
    static func at(_ name: String) -> URL {
        FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".config/os27/" + name)
    }
    static func exists(_ f: URL) -> Bool { FileManager.default.fileExists(atPath: f.path) }

    // Contents of a small regular file (not a link). "forbidden" are the permission bits it must not have.
    static func data(_ f: URL, forbidden: Int) -> Data? {
        guard let a = try? FileManager.default.attributesOfItem(atPath: f.path), (a[.type] as? FileAttributeType) == .typeRegular,
              let perm = a[.posixPermissions] as? NSNumber, perm.intValue & forbidden == 0,
              let d = try? Data(contentsOf: f), d.count < 16 * 1024 else { return nil }
        return d
    }
    static func json(_ f: URL, forbidden: Int) -> [String: Any]? {
        data(f, forbidden: forbidden).flatMap { (try? JSONSerialization.jsonObject(with: $0)) as? [String: Any] }
    }
    // Files with a secret must be readable only by the user, the others writable only by the user.
    static let secret = 0o077, settings = 0o022

    // A key that can go in an HTTP header: visible ASCII, no spaces.
    static func key(_ v: Any?) -> String? {
        guard let k = (v as? String)?.trimmingCharacters(in: .whitespacesAndNewlines),
              k.range(of: "\\A[\\x21-\\x7E]{1,512}\\z", options: .regularExpression) != nil else { return nil }
        return k
    }
    // A base address without a final slash: https, or http on this Mac only (a local server).
    static func address(_ v: Any?) -> String? {
        guard var s = (v as? String)?.trimmingCharacters(in: .whitespacesAndNewlines), s.count <= 500 else { return nil }
        while s.hasSuffix("/") { s.removeLast() }
        guard let c = URLComponents(string: s), let host = c.host?.lowercased(), !host.isEmpty,
              c.user == nil, c.password == nil, c.query == nil, c.fragment == nil else { return nil }
        let scheme = c.scheme?.lowercased(), here = ["localhost", "127.0.0.1", "::1", "[::1]"].contains(host)
        return scheme == "https" || (scheme == "http" && here) ? s : nil
    }
}

// Off the main thread: the first access to a protected folder waits for the macOS permission prompt, launchctl and the
// Python scripts take their time. Serial queues, so the order of the writes is kept.
let vaultQueue = DispatchQueue(label: "local.os27.vault", qos: .userInitiated)
let agentQueue = DispatchQueue(label: "local.os27.agents", qos: .utility)
let calendarQueue = DispatchQueue(label: "local.os27.calendar", qos: .userInitiated)

// "YYYY-MM-DD" days: strict parsing (2030-02-30 is refused) and the local day of today.
enum Day {
    static let utc: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.calendar = Calendar(identifier: .gregorian)
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd"
        f.isLenient = false
        return f
    }()
    static func parse(_ s: String) -> Date? {
        guard s.range(of: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$", options: .regularExpression) != nil,
              let d = utc.date(from: s), utc.string(from: d) == s else { return nil }
        return d
    }
    static func today(_ now: Date = Date()) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.calendar = Calendar(identifier: .gregorian)
        f.timeZone = TimeZone.current
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: now)
    }
    static func ms(_ d: Date?) -> Any { d.map { Int(($0.timeIntervalSince1970 * 1000).rounded()) } ?? NSNull() }
}

// Strava, through the Worker in strava-worker/. strava.json is {"url": "https://...", "key": "..."}, written by
// strava-worker/setup.sh; the key only goes in the X-App-Key header, or in the /auth link opened in the browser.
enum Strava {
    struct Access { let url: String; let key: String }
    static let maxSpanDays = 62          // the limit of the Worker
    static var configFile: URL { ConfigFile.at("strava.json") }
    static var inFlight = false          // main thread only, like runInFlight
    static var runInFlight = false

    static func read(_ file: URL = configFile) -> Access? {
        guard let o = ConfigFile.json(file, forbidden: ConfigFile.secret),
              let url = ConfigFile.address(o["url"]), let key = ConfigFile.key(o["key"]) else { return nil }
        return Access(url: url, key: key)
    }
    static func readError(_ file: URL = configFile) -> String { ConfigFile.exists(file) ? "bad_config" : "no_key" }
    static func rangeOK(_ from: String, _ to: String) -> Bool {
        guard let a = Day.parse(from), let b = Day.parse(to), a <= b else { return false }
        return b.timeIntervalSince(a) / 86400 <= Double(maxSpanDays)
    }

    // Strict percent-encoding: + & = / are escaped too.
    static func encode(_ s: String) -> String {
        let ok = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
        return s.addingPercentEncoding(withAllowedCharacters: ok) ?? ""
    }
    static func authURL(key: String, base: String) -> URL? { URL(string: base + "/auth?key=" + encode(key)) }
    static func daysRequest(from: String, to: String, key: String, base: String) -> URLRequest? {
        guard var c = URLComponents(string: base + "/days") else { return nil }
        c.queryItems = [URLQueryItem(name: "from", value: from), URLQueryItem(name: "to", value: to)]
        guard let u = c.url else { return nil }
        return signed(u, key)
    }

    static func cleanId(_ id: String) -> String? {
        id.range(of: "\\A[1-9][0-9]{0,18}\\z", options: .regularExpression) != nil ? id : nil
    }
    static func runRequest(id: String, key: String, base: String) -> URLRequest? {
        guard let i = cleanId(id), let u = URL(string: base + "/run?id=" + i) else { return nil }
        return signed(u, key)
    }
    static func signed(_ u: URL, _ key: String) -> URLRequest {
        var r = URLRequest(url: u, cachePolicy: .reloadIgnoringLocalAndRemoteCacheData, timeoutInterval: 20)
        r.httpMethod = "GET"
        r.setValue(key, forHTTPHeaderField: "X-App-Key")
        r.setValue("application/json", forHTTPHeaderField: "Accept")
        return r
    }
    static func reply(ok: Bool, status: Int, text: String?, error: String?) -> [String: Any] {
        ["ok": ok, "status": status, "text": text.map { $0 as Any } ?? NSNull(), "error": error.map { $0 as Any } ?? NSNull()]
    }

    // Redirects are not followed: the header with the key must not go elsewhere.
    final class NoRedirect: NSObject, URLSessionTaskDelegate {
        func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                        newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
            completionHandler(nil)
        }
    }

    // Call days and run on the main thread; done arrives on the main thread. {ok, status, text, error}
    static func days(from: String, to: String, file: URL = configFile, done: @escaping ([String: Any]) -> Void) {
        guard rangeOK(from, to) else { done(reply(ok: false, status: 0, text: nil, error: "bad_range")); return }
        guard !inFlight else { done(reply(ok: false, status: 0, text: nil, error: "busy")); return }
        inFlight = true
        fetch(file, { daysRequest(from: from, to: to, key: $0.key, base: $0.url) }) { inFlight = false; done($0) }
    }

    static func run(id: String, file: URL = configFile, done: @escaping ([String: Any]) -> Void) {
        guard cleanId(id) != nil else { done(reply(ok: false, status: 0, text: nil, error: "bad_id")); return }
        guard !runInFlight else { done(reply(ok: false, status: 0, text: nil, error: "busy")); return }
        runInFlight = true
        fetch(file, { runRequest(id: id, key: $0.key, base: $0.url) }) { runInFlight = false; done($0) }
    }

    private static func fetch(_ file: URL, _ make: @escaping (Access) -> URLRequest?, _ done: @escaping ([String: Any]) -> Void) {
        let finish = { (r: [String: Any]) in DispatchQueue.main.async { done(r) } }
        DispatchQueue.global(qos: .utility).async {
            guard let access = read(file) else { finish(reply(ok: false, status: 0, text: nil, error: readError(file))); return }
            guard let req = make(access) else {
                finish(reply(ok: false, status: 0, text: nil, error: "network")); return
            }
            let cfg = URLSessionConfiguration.ephemeral
            cfg.requestCachePolicy = .reloadIgnoringLocalAndRemoteCacheData
            cfg.urlCache = nil
            cfg.timeoutIntervalForRequest = 20
            cfg.timeoutIntervalForResource = 30
            let session = URLSession(configuration: cfg, delegate: NoRedirect(), delegateQueue: nil)
            session.dataTask(with: req) { data, resp, err in
                session.finishTasksAndInvalidate()
                guard err == nil, let http = resp as? HTTPURLResponse else {
                    finish(reply(ok: false, status: 0, text: nil, error: "network")); return
                }
                let text = data.map { String(decoding: $0, as: UTF8.self) } ?? ""
                let ok = (200..<300).contains(http.statusCode)
                finish(reply(ok: ok, status: http.statusCode, text: text, error: ok ? nil : "http"))
            }.resume()
        }
    }
    static func openAuth(file: URL = configFile, done: @escaping ([String: Any]) -> Void) {
        guard let a = read(file) else { done(["ok": false, "error": readError(file)]); return }
        guard let u = authURL(key: a.key, base: a.url) else { done(["ok": false, "error": "bad_config"]); return }
        NSWorkspace.shared.open(u)
        done(["ok": true, "error": NSNull()])
    }
}

// A JSON file written by one of the scripts: {exists, text, mtimeMs}.
func readDataJSON(_ name: String, _ data: URL) -> [String: Any] {
    let f = data.appendingPathComponent(name)
    guard let attrs = try? FileManager.default.attributesOfItem(atPath: f.path) else {
        return ["exists": false, "text": NSNull(), "mtimeMs": NSNull()]
    }
    let text = try? String(contentsOf: f, encoding: .utf8)
    return ["exists": true, "text": text.map { $0 as Any } ?? NSNull(), "mtimeMs": Day.ms(attrs[.modificationDate] as? Date)]
}

enum Garmin {
    static func load(_ data: URL = dataDir) -> [String: Any] { readDataJSON("garmin.json", data) }
}

enum Agenda {
    static func load(_ data: URL = dataDir) -> [String: Any] { readDataJSON("agenda.json", data) }
}

// A LaunchAgent that runs <project>/<sub>/<script> twice an hour and at login. Env holds the paths and launchctl.
// The secret of an agent is only checked for existence, never read.
struct SyncAgent {
    let label: String
    let sub: String         // folder of the project with the script and its .venv
    let script: String
    let logName: String     // in ~/Library/Logs
    let secret: String      // under the home folder
    let secretKey: String   // its name in the reply

    static let garmin = SyncAgent(label: "local.os27.garmin", sub: "garmin", script: "garmin_sync.py",
                                  logName: "os27-garmin.log", secret: ".config/os27/garmin-api-key", secretKey: "tokens")
    static let agenda = SyncAgent(label: "local.os27.agenda", sub: "agenda", script: "agenda_sync.py",
                                  logName: "os27-agenda.log", secret: ".config/os27/agenda.json", secretKey: "config")
    static let posta = SyncAgent(label: "local.os27.posta", sub: "agenda", script: "gmail_sync.py",
                                 logName: "os27-posta.log", secret: ".config/os27/gmail-token.json", secretKey: "token")

    // The clone of the repository: build.sh writes its path in Info.plist.
    static let defaultProjectDir = projectDir(Bundle.main.object(forInfoDictionaryKey: "OS27ProjectDir"))
    static func projectDir(_ v: Any?) -> String { (v as? String).flatMap { $0.hasPrefix("/") ? $0 : nil } ?? "~/27-os" }

    // Fixed minutes: with StartCalendarInterval a run missed during sleep starts on wake.
    static let minutes = [3, 33]
    struct Env {
        var agentsDir: URL
        var logsDir: URL
        var tokensDir: URL
        var uid: uid_t
        var launchctl: ([String]) -> (code: Int32, err: String)
        var retryDelay: useconds_t = 1_000_000
        var agent: SyncAgent = .garmin
        var plist: URL { agentsDir.appendingPathComponent("\(agent.label).plist") }
        var log: URL { logsDir.appendingPathComponent(agent.logName) }
        var service: String { "gui/\(uid)/\(agent.label)" }
        static var live: Env { live(.garmin) }
        static func live(_ a: SyncAgent) -> Env {
            let home = FileManager.default.homeDirectoryForCurrentUser
            return Env(agentsDir: home.appendingPathComponent("Library/LaunchAgents", isDirectory: true),
                       logsDir: home.appendingPathComponent("Library/Logs", isDirectory: true),
                       tokensDir: home.appendingPathComponent(a.secret),
                       uid: getuid(), launchctl: runLaunchctl, agent: a)
        }
    }
    static func runLaunchctl(_ args: [String]) -> (code: Int32, err: String) {
        let p = Process()
        p.executableURL = URL(fileURLWithPath: "/bin/launchctl")
        p.arguments = args
        let errPipe = Pipe()
        p.standardError = errPipe
        p.standardOutput = FileHandle.nullDevice
        p.standardInput = FileHandle.nullDevice
        do { try p.run() } catch { return (-1, error.localizedDescription) }
        let data = errPipe.fileHandleForReading.readDataToEndOfFile()
        p.waitUntilExit()
        return (p.terminationStatus, String(decoding: data, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines))
    }

    // Absolute path of a project folder; empty means the default one, a relative path is refused.
    static func expand(_ p: String?) -> String? {
        let t = (p ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let raw = t.isEmpty ? defaultProjectDir : t
        guard raw.count <= 1024, !raw.contains("\0") else { return nil }
        let full = (raw as NSString).expandingTildeInPath
        guard full.hasPrefix("/") else { return nil }
        return URL(fileURLWithPath: full, isDirectory: true).standardizedFileURL.path
    }
    func python(_ dir: String) -> String { dir + "/" + sub + "/.venv/bin/python" }
    func scriptPath(_ dir: String) -> String { dir + "/" + sub + "/" + script }
    func projectOk(_ dir: String?) -> Bool {
        guard let dir = dir else { return false }
        var isDir: ObjCBool = false
        let fm = FileManager.default
        return fm.fileExists(atPath: dir, isDirectory: &isDir) && isDir.boolValue
            && fm.isExecutableFile(atPath: python(dir)) && fm.fileExists(atPath: scriptPath(dir))
    }
    func plistDict(projectDir dir: String, log: String) -> [String: Any] {
        ["Label": label,
         "ProgramArguments": [python(dir), scriptPath(dir)],
         "WorkingDirectory": dir + "/" + sub,
         "StartCalendarInterval": SyncAgent.minutes.map { ["Minute": $0] },
         "RunAtLoad": true,
         "StandardOutPath": log,
         "StandardErrorPath": log,
         "ProcessType": "Background"]
    }

    static func writePlist(_ dict: [String: Any], to url: URL) throws {
        let data = try PropertyListSerialization.data(fromPropertyList: dict, format: .xml, options: 0)
        try data.write(to: url, options: .atomic)
    }

    // The project folder of the installed agent. nil also when that folder is no longer there: after a move the page finds
    // the agent not loaded and installs it again from the folder of this build.
    func installedProjectDir(_ env: Env) -> String? {
        guard let data = try? Data(contentsOf: env.plist),
              let d = (try? PropertyListSerialization.propertyList(from: data, options: [], format: nil)) as? [String: Any],
              let wd = d["WorkingDirectory"] as? String, wd.hasSuffix("/" + sub) else { return nil }
        let dir = String(wd.dropLast(sub.count + 1))
        return projectOk(dir) ? dir : nil
    }
    static func status(projectDir dir: String?, env: Env, ok: Bool = true, error: String? = nil) -> [String: Any] {
        let fm = FileManager.default
        return ["ok": ok, "error": error.map { $0 as Any } ?? NSNull(),
                "installed": fm.fileExists(atPath: env.plist.path),
                "loaded": env.agent.installedProjectDir(env) != nil && env.launchctl(["print", env.service]).code == 0,
                env.agent.secretKey: fm.fileExists(atPath: env.tokensDir.path),
                "projectOk": env.agent.projectOk(dir),
                "projectDir": dir.map { $0 as Any } ?? NSNull(),
                "plist": env.plist.path, "log": env.log.path]
    }
    static func launchctlError(_ err: String) -> String { "launchctl: " + String(err.prefix(200)) }

    // on: nil only reports, true writes the plist and loads it, false unloads and removes it.
    static func apply(on: Bool?, projectDir: String?, env: Env) -> [String: Any] {
        let a = env.agent
        let given = projectDir.map { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty } ?? false
        let dir = given ? expand(projectDir) : (a.installedProjectDir(env) ?? expand(nil))
        guard let on = on else { return status(projectDir: dir, env: env) }
        let fm = FileManager.default
        if on {
            guard let d = dir, a.projectOk(d) else { return status(projectDir: dir, env: env, ok: false, error: "project_not_found") }
            do {
                try fm.createDirectory(at: env.agentsDir, withIntermediateDirectories: true)
                try fm.createDirectory(at: env.logsDir, withIntermediateDirectories: true)
                try writePlist(a.plistDict(projectDir: d, log: env.log.path), to: env.plist)
            } catch { return status(projectDir: dir, env: env, ok: false, error: "plist: " + error.localizedDescription) }
            let out = env.launchctl(["bootout", env.service])
            var r = env.launchctl(["bootstrap", "gui/\(env.uid)", env.plist.path])
            // right after a bootout the service may still be closing
            if r.code != 0 && out.code == 0 { usleep(env.retryDelay); r = env.launchctl(["bootstrap", "gui/\(env.uid)", env.plist.path]) }
            if r.code != 0 { return status(projectDir: dir, env: env, ok: false, error: launchctlError(r.err)) }
            return status(projectDir: dir, env: env)
        }
        _ = env.launchctl(["bootout", env.service])
        if fm.fileExists(atPath: env.plist.path) {
            do { try fm.removeItem(at: env.plist) } catch {
                return status(projectDir: dir, env: env, ok: false, error: "plist: " + error.localizedDescription)
            }
        }
        return status(projectDir: dir, env: env)
    }

    // Runs the script now, unless it is already running.
    static func kick(env: Env) -> [String: Any] {
        let r = env.launchctl(["kickstart", env.service])
        return r.code == 0 ? ["ok": true, "error": NSNull()] : ["ok": false, "error": launchctlError(r.err)]
    }
}

enum GarminAgent {
    typealias Env = SyncAgent.Env
    static let label = SyncAgent.garmin.label
    static func expand(_ p: String?) -> String? { SyncAgent.expand(p) }
    static func projectOk(_ dir: String?) -> Bool { SyncAgent.garmin.projectOk(dir) }
    static func apply(on: Bool?, projectDir: String?, env: Env = .live) -> [String: Any] { SyncAgent.apply(on: on, projectDir: projectDir, env: env) }
    static func kick(env: Env = .live) -> [String: Any] { SyncAgent.kick(env: env) }
}

enum AgendaAgent {
    static func apply(on: Bool?, projectDir: String?, env: SyncAgent.Env = .live(.agenda)) -> [String: Any] {
        SyncAgent.apply(on: on, projectDir: projectDir, env: env)
    }
    static func kick(env: SyncAgent.Env = .live(.agenda)) -> [String: Any] { SyncAgent.kick(env: env) }
}

enum MailAgent {
    static func apply(on: Bool?, projectDir: String?, env: SyncAgent.Env = .live(.posta)) -> [String: Any] {
        SyncAgent.apply(on: on, projectDir: projectDir, env: env)
    }
    // Stops the agent, then deletes the Gmail token and mail.json.
    static func unlink(env: SyncAgent.Env = .live(.posta), dir: URL = dataDir) -> [String: Any] {
        let r = SyncAgent.apply(on: false, projectDir: nil, env: env), fm = FileManager.default
        guard r["ok"] as? Bool == true else { return r }
        for f in [env.tokensDir, dir.appendingPathComponent("mail.json")] where fm.fileExists(atPath: f.path) {
            do { try fm.removeItem(at: f) } catch { return ["ok": false, "error": "non cancellato: " + f.lastPathComponent] }
        }
        return ["ok": true, "error": NSNull()]
    }
}

// Writes to Google Calendar with agenda/calendar_write.py: a Process with separate --name=value arguments, never a shell.
// The reply is the JSON on the last line of its output.
enum CalendarWrite {
    static let dateOnly = "^[0-9]{4}-[0-9]{2}-[0-9]{2}$"
    static let dateTime = "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$"
    // Shown to the user as it is, also by CalendarAuth.
    static let notSetUp = "Non trovo agenda/.venv nella cartella di 27 OS: lancia ./setup.sh e scegli il modulo di Google."
    static func python(_ projectDir: String) -> String { projectDir + "/agenda/.venv/bin/python" }
    static func script(_ projectDir: String) -> String { projectDir + "/agenda/calendar_write.py" }
    static func projectOk(_ dir: String) -> Bool {
        let fm = FileManager.default
        return fm.isExecutableFile(atPath: python(dir)) && fm.fileExists(atPath: script(dir))
    }
    static func matches(_ s: String, _ pattern: String) -> Bool { s.range(of: pattern, options: .regularExpression) != nil }

    static func validate(_ body: [String: Any]) -> (args: [String]?, error: String?) {
        guard let raw = body["title"] as? String else { return (nil, "bad_title") }
        let title = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if title.isEmpty || title.count > 200 || title.unicodeScalars.contains(where: { $0.value < 0x20 || $0.value == 0x7F }) {
            return (nil, "bad_title")
        }
        var allDay = false
        if let v = body["allDay"], !(v is NSNull) {
            guard let b = v as? Bool else { return (nil, "bad_allDay") }
            allDay = b
        }
        let pattern = allDay ? dateOnly : dateTime
        guard let start = body["start"] as? String, matches(start, pattern) else { return (nil, "bad_start") }
        var end: String?
        if let v = body["end"], !(v is NSNull) {
            guard let s = v as? String, matches(s, pattern) else { return (nil, "bad_end") }
            end = s
        }
        var desc = ""
        if let v = body["desc"], !(v is NSNull) {
            guard let s = v as? String, s.count <= 2000 else { return (nil, "bad_desc") }
            desc = s
        }
        var args = ["--title=" + title, "--start=" + start]
        if let e = end { args.append("--end=" + e) }
        if allDay { args.append("--all-day") }
        if !desc.isEmpty { args.append("--desc=" + desc) }
        return (args, nil)
    }

    static func parse(_ out: String) -> [String: Any] {
        let lines = out.components(separatedBy: .newlines).filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
        guard let last = lines.last,
              let d = (try? JSONSerialization.jsonObject(with: Data(last.utf8))) as? [String: Any],
              d["ok"] is Bool else { return ["ok": false, "error": "bad_output"] }
        return d
    }
    static func run(python: String, arguments: [String], timeout: TimeInterval = 30) -> [String: Any] {
        let p = Process()
        p.executableURL = URL(fileURLWithPath: python)
        p.arguments = arguments
        p.standardInput = FileHandle.nullDevice
        p.standardError = FileHandle.nullDevice
        let pipe = Pipe()
        p.standardOutput = pipe
        let done = DispatchSemaphore(value: 0)
        p.terminationHandler = { _ in done.signal() }
        do { try p.run() } catch { return ["ok": false, "error": "launch"] }
        // read on another queue, or a long output would fill the pipe and block the script
        var out = Data()
        let reader = DispatchGroup()
        reader.enter()
        DispatchQueue.global(qos: .utility).async {
            out = pipe.fileHandleForReading.readDataToEndOfFile()
            reader.leave()
        }
        if done.wait(timeout: .now() + timeout) == .timedOut {
            p.terminate()
            _ = reader.wait(timeout: .now() + 2)
            return ["ok": false, "error": "timeout"]
        }
        guard reader.wait(timeout: .now() + 2) == .success else { return ["ok": false, "error": "bad_output"] }
        return parse(String(decoding: out, as: UTF8.self))
    }
    static func create(_ body: [String: Any], projectDir: String? = nil, timeout: TimeInterval = 30) -> [String: Any] {
        let v = validate(body)
        guard let args = v.args else { return ["ok": false, "error": v.error ?? "bad_request"] }
        guard let dir = SyncAgent.expand(projectDir), projectOk(dir) else { return ["ok": false, "error": notSetUp] }
        return run(python: python(dir), arguments: [script(dir)] + args, timeout: timeout)
    }

    // The folder of the installed calendar agent, otherwise the default one.
    static func liveProjectDir() -> String? {
        SyncAgent.agenda.installedProjectDir(.live(.agenda)) ?? SyncAgent.expand(nil)
    }
}

// Opens Terminal on an authorisation script. The command only has fixed paths of the project, nothing from the page.
enum CalendarAuth {
    static func shellQuote(_ s: String) -> String { "'" + s.replacingOccurrences(of: "'", with: "'\\''") + "'" }
    static func appleScriptString(_ s: String) -> String {
        "\"" + s.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"") + "\""
    }

    static func command(_ projectDir: String, _ file: String = "calendar_auth.py") -> String {
        "cd " + shellQuote(projectDir + "/agenda") + " && " + shellQuote(projectDir + "/agenda/.venv/bin/python") + " " + file
    }
    static func script(_ projectDir: String, _ file: String = "calendar_auth.py") -> String {
        "tell application \"Terminal\"\nactivate\ndo script " + appleScriptString(command(projectDir, file)) + "\nend tell"
    }
    static func projectOk(_ dir: String, _ file: String = "calendar_auth.py") -> Bool {
        let fm = FileManager.default
        return fm.isExecutableFile(atPath: dir + "/agenda/.venv/bin/python") && fm.fileExists(atPath: dir + "/agenda/" + file)
    }
    static func open(projectDir: String? = nil, file: String = "calendar_auth.py", runner: (String) -> Int32 = CalendarAuth.osascript) -> [String: Any] {
        guard let dir = SyncAgent.expand(projectDir), projectOk(dir, file) else { return ["ok": false, "error": CalendarWrite.notSetUp] }
        return runner(script(dir, file)) == 0 ? ["ok": true, "error": NSNull()] : ["ok": false, "error": "osascript"]
    }
    static func osascript(_ src: String) -> Int32 {
        let p = Process()
        p.executableURL = URL(fileURLWithPath: "/usr/bin/osascript")
        p.arguments = ["-e", src]
        p.standardInput = FileHandle.nullDevice
        p.standardOutput = FileHandle.nullDevice
        p.standardError = FileHandle.nullDevice
        do { try p.run() } catch { return -1 }
        p.waitUntilExit()
        return p.terminationStatus
    }
}

// Global shortcut with RegisterEventHotKey, which needs no Accessibility permission.
enum Hotkey {
    static let combos: [String: (key: UInt32, mods: UInt32)] = [
        "opt-space": (UInt32(kVK_Space), UInt32(optionKey)),
        "ctrl-opt-space": (UInt32(kVK_Space), UInt32(controlKey | optionKey)),
        "cmd-shift-k": (UInt32(kVK_ANSI_K), UInt32(cmdKey | shiftKey))
    ]
    static let defaultCombo = "opt-space"
    static let defaultsKey = "hotkey"
    static var defaults: UserDefaults? = .standard // nil: the choice stays in memory
    static var memory: String?
    static var saved: String {
        get {
            let s = (defaults.map { $0.string(forKey: defaultsKey) } ?? memory) ?? defaultCombo
            return combos[s] != nil ? s : defaultCombo
        }
        set { if let d = defaults { d.set(newValue, forKey: defaultsKey) } else { memory = newValue } }
    }
    static var current: String?
    static var ref: EventHotKeyRef?
    static var action: () -> Void = {}
    static var handlerInstalled = false
    struct Registrar {
        var register: (UInt32, UInt32) -> (OSStatus, EventHotKeyRef?)
        var unregister: (EventHotKeyRef?) -> Void
        static let live = Registrar(register: { key, mods in
            var r: EventHotKeyRef?
            let id = EventHotKeyID(signature: OSType(0x4F533237), id: 1) // 'OS27'
            let st = RegisterEventHotKey(key, mods, id, GetApplicationEventTarget(), 0, &r)
            return (st, r)
        }, unregister: { r in if let r = r { UnregisterEventHotKey(r) } })
    }
    static var registrar = Registrar.live
    static func installHandler() {
        guard !handlerInstalled else { return }
        handlerInstalled = true
        var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), { _, _, _ in
            DispatchQueue.main.async { Hotkey.action() }
            return noErr
        }, 1, &spec, nil, nil)
    }

    static func set(_ combo: String) -> [String: Any] {
        guard let pair = combos[combo] else { return ["ok": false, "error": "bad_combo", "combo": current ?? NSNull()] }
        if combo == current && ref != nil { saved = combo; return ["ok": true, "combo": combo] }
        let oldCombo = current
        if ref != nil { registrar.unregister(ref) }
        ref = nil; current = nil
        let (st, r) = registrar.register(pair.key, pair.mods)
        if st == noErr {
            ref = r; current = combo; saved = combo
            return ["ok": true, "combo": combo]
        }
        // taken or refused: back to the previous one
        if let old = oldCombo, let op = combos[old] {
            let (st2, r2) = registrar.register(op.key, op.mods)
            if st2 == noErr { ref = r2; current = old }
        }
        let err = st == OSStatus(eventHotKeyExistsErr) ? "busy" : "register_\(st)"
        return ["ok": false, "error": err, "combo": current ?? NSNull()]
    }

    static func status() -> [String: Any] {
        current.map { ["ok": true, "combo": $0] } ?? ["ok": false, "error": "not_registered", "combo": NSNull()]
    }
    static func start(action: @escaping () -> Void) -> [String: Any] {
        Hotkey.action = action
        installHandler()
        return set(saved)
    }
}

// The capture panel: one field, near the top of the screen. Return sends the text to the page (send) and shows its reply,
// Esc closes it. An answer {got, head, text, rows: [{t, v}], cover, unknown} stays open under the field.
final class CapturePanel: NSObject, NSTextFieldDelegate, NSWindowDelegate {
    final class KeyPanel: NSPanel { override var canBecomeKey: Bool { true } } // a borderless panel would refuse
    typealias Send = (String, @escaping ([String: Any]?) -> Void) -> Void
    static let width: CGFloat = 520, height: CGFloat = 72, side: CGFloat = 20
    static let hint = "Invio per salvare · Esc per chiudere"
    static var ghost = "Cattura: «dentista venerdì alle 10», «comprare latte»…"
    let panel: KeyPanel
    let field: NSTextField
    let label: NSTextField
    var send: Send
    var showResult: TimeInterval = 1.2
    var closeWork: DispatchWorkItem?
    var busy = false
    var answers: [NSView] = []
    var turn = 0 // a reply that arrives after Esc or a new opening is dropped
    var asked = ""

    init(send: @escaping Send) {
        self.send = send
        let rect = NSRect(x: 0, y: 0, width: CapturePanel.width, height: CapturePanel.height)
        panel = KeyPanel(contentRect: rect, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: true)
        field = NSTextField(frame: NSRect(x: CapturePanel.side, y: 30, width: CapturePanel.width - 2 * CapturePanel.side, height: 28))
        label = NSTextField(labelWithString: "")
        super.init()
        panel.delegate = self
        panel.isFloatingPanel = true
        panel.level = .floating
        panel.hidesOnDeactivate = false
        panel.isReleasedWhenClosed = false
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        panel.isOpaque = false
        panel.backgroundColor = .clear
        let content = CapturePanel.glass(rect)
        panel.contentView = content

        let font = NSFont.systemFont(ofSize: 17, weight: .medium), muted = CapturePanel.muted
        field.placeholderAttributedString = NSAttributedString(string: CapturePanel.ghost,
                                                               attributes: [.font: font, .foregroundColor: muted])
        field.font = font
        field.textColor = .white
        field.isBordered = false
        field.drawsBackground = false
        field.focusRingType = .none
        field.delegate = self
        content.addSubview(field)
        field.autoresizingMask = [.minYMargin]; label.autoresizingMask = [.minYMargin]
        label.frame = NSRect(x: CapturePanel.side, y: 12, width: CapturePanel.width - 2 * CapturePanel.side, height: 16)
        label.font = NSFont.systemFont(ofSize: 12)
        label.textColor = muted
        content.addSubview(label)
    }
    static let muted = NSColor(srgbRed: 205 / 255, green: 210 / 255, blue: 220 / 255, alpha: 1)

    static func glass(_ rect: NSRect) -> NSView {
        let content = NSVisualEffectView(frame: rect)
        content.material = .hudWindow
        content.state = .active
        content.wantsLayer = true
        content.layer?.cornerRadius = 22
        content.layer?.cornerCurve = .continuous
        content.layer?.masksToBounds = true
        // the veil keeps the text readable over a white window
        let veil = NSView(frame: rect)
        veil.autoresizingMask = [.width, .height]
        veil.wantsLayer = true
        veil.layer?.backgroundColor = NSColor(srgbRed: 14 / 255, green: 20 / 255, blue: 36 / 255, alpha: 0.5).cgColor
        content.addSubview(veil)
        return content
    }
    static func message(_ reply: [String: Any]?) -> String {
        if reply?["ok"] as? Bool == true { return "✓ " + ((reply?["said"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "Fatto") }
        return "✗ " + ((reply?["error"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "Non riuscito")
    }
    func open() {
        closeWork?.cancel(); closeWork = nil
        busy = false
        turn += 1
        clear()
        field.stringValue = ""
        label.stringValue = CapturePanel.hint
        if let f = (NSScreen.main ?? NSScreen.screens.first)?.visibleFrame {
            panel.setFrameOrigin(NSPoint(x: f.midX - CapturePanel.width / 2, y: f.maxY - CapturePanel.height - 80))
        }
        field.placeholderAttributedString = NSAttributedString(string: CapturePanel.ghost, attributes: [.font: field.font as Any, .foregroundColor: CapturePanel.muted])
        panel.makeKeyAndOrderFront(nil)
        panel.makeFirstResponder(field)
    }
    func close() {
        closeWork?.cancel(); closeWork = nil
        busy = false
        turn += 1
        panel.orderOut(nil)
    }
    func submit(_ raw: String) {
        let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty { close(); return }
        if busy { return }
        busy = true
        asked = raw
        clear()
        label.stringValue = "…"
        let t = turn
        send(text) { reply in DispatchQueue.main.async { if t == self.turn { self.finish(reply) } } }
    }

    func finish(_ reply: [String: Any]?) {
        if let a = reply?["answer"] as? [String: Any] { show(a); return }
        label.stringValue = CapturePanel.message(reply)
        if reply?["ok"] as? Bool == true { field.stringValue = "" }
        closeWork?.cancel()
        let work = DispatchWorkItem { [weak self] in self?.close() }
        closeWork = work
        DispatchQueue.main.asyncAfter(deadline: .now() + showResult, execute: work)
    }

    static func rows(_ a: [String: Any], width: CGFloat) -> [(NSView, CGFloat)] {
        func str(_ k: String, _ n: Int) -> String { String((a[k] as? String ?? "").prefix(n)) }
        func text(_ t: String, _ size: CGFloat, _ color: NSColor, _ weight: NSFont.Weight = .regular) -> (NSView, CGFloat) {
            let l = NSTextField(wrappingLabelWithString: t)
            l.font = NSFont.systemFont(ofSize: size, weight: weight)
            l.textColor = color
            l.isSelectable = true
            l.preferredMaxLayoutWidth = width
            return (l, ceil(l.sizeThatFits(NSSize(width: width, height: 1000)).height))
        }
        var out: [(NSView, CGFloat)] = []
        if !str("got", 160).isEmpty { out.append(text(str("got", 160), 12, muted)) }
        if !str("head", 80).isEmpty { out.append(text(str("head", 80), 24, .white, .semibold)) }
        if !str("text", 400).isEmpty { out.append(text(str("text", 400), 14, .white)) }
        for r in (a["rows"] as? [[String: Any]] ?? []).prefix(5) {
            let box = NSView(), left = text(String((r["t"] as? String ?? "").prefix(80)), 13, .white), right = text(String((r["v"] as? String ?? "").prefix(40)), 13, muted)
            guard let l = left.0 as? NSTextField, let v = right.0 as? NSTextField else { continue }
            l.maximumNumberOfLines = 1; l.lineBreakMode = .byTruncatingTail; v.alignment = .right
            let vw = min(200, ceil(v.intrinsicContentSize.width) + 4)
            l.frame = NSRect(x: 0, y: 0, width: width - vw - 12, height: 18); v.frame = NSRect(x: width - vw, y: 0, width: vw, height: 18)
            box.addSubview(l); box.addSubview(v)
            out.append((box, 18))
        }
        if !str("cover", 200).isEmpty { out.append(text(str("cover", 200), 12, muted)) }
        return out
    }
    func show(_ a: [String: Any]) {
        closeWork?.cancel(); closeWork = nil
        busy = false
        clear()
        label.stringValue = a["unknown"] as? Bool == true ? "Invio di nuovo: la salvo in Da fare · Esc per chiudere" : "Esc per chiudere"
        guard let content = panel.contentView else { return }
        let w = CapturePanel.width - 2 * CapturePanel.side, list = CapturePanel.rows(a, width: w)
        let tall = list.reduce(CGFloat(12)) { $0 + $1.1 + 6 }
        resize(CapturePanel.height + tall)
        var y = tall
        for (v, h) in list {
            y -= h
            v.frame = NSRect(x: CapturePanel.side, y: y, width: w, height: h)
            v.autoresizingMask = [.maxYMargin]
            content.addSubview(v)
            answers.append(v)
            y -= 6
        }
        // typing replaces the old question, not what was typed while waiting
        if field.stringValue == asked { field.currentEditor()?.selectAll(nil) }
    }
    func clear() {
        answers.forEach { $0.removeFromSuperview() }
        answers = []
        resize(CapturePanel.height)
    }
    // a click outside closes the panel only when it shows an answer
    func windowDidResignKey(_ n: Notification) { if !answers.isEmpty { close() } }
    func resize(_ h: CGFloat) {
        let f = panel.frame
        if f.height != h { panel.setFrame(NSRect(x: f.minX, y: f.maxY - h, width: f.width, height: h), display: true) }
    }
    func control(_ control: NSControl, textView: NSTextView, doCommandBy sel: Selector) -> Bool {
        if sel == #selector(NSResponder.insertNewline(_:)) { submit(field.stringValue); return true }
        if sel == #selector(NSResponder.cancelOperation(_:)) { close(); return true }
        return false
    }
}

// The «Adesso» panel: the current block, small and always on top. It never takes the keyboard focus. The page decides its
// content; only the clicks start here.
final class NowPanel: NSObject, NSWindowDelegate {
    final class QuietPanel: NSPanel {
        override var canBecomeKey: Bool { false }
        override var canBecomeMain: Bool { false }
    }
    // The first click counts even when another app is in front.
    final class PanelButton: NSButton {
        override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
        override var isHighlighted: Bool { didSet { alphaValue = isHighlighted ? 0.6 : 1 } }
    }
    struct View: Equatable {
        var title: String, time: String, todo: [String], next: String, folder: Bool, askId: String, ask: String, blockId: String
        // nil when there is nothing to show
        init?(_ v: [String: Any]?) {
            func text(_ x: Any?, _ max: Int) -> String {
                String((x as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines).prefix(max))
            }
            guard let v = v else { return nil }
            title = text(v["title"], 200); blockId = v["blockId"] as? String ?? ""
            guard !title.isEmpty, !blockId.isEmpty else { return nil }
            time = text(v["time"], 80); next = text(v["next"], 120)
            todo = (v["todo"] as? [Any] ?? []).map { text($0, 160) }.filter { !$0.isEmpty }.prefix(3).map { $0 }
            folder = !text(v["folder"], 300).isEmpty
            let a = v["ask"] as? [String: Any]
            ask = text(a?["text"], 120)
            askId = (a?["id"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? blockId
        }
    }
    static let width: CGFloat = 300, side: CGFloat = 16, margin: CGFloat = 16
    static let defaultsKey = "nowPanelTopLeft"
    let panel: QuietPanel
    var click: (String, String) -> Void // action, id
    var defaults: UserDefaults? = .standard // nil: the position stays in memory
    var memory: [Double]?
    var screens: () -> [NSRect] = { NSScreen.screens.map { $0.visibleFrame } }
    var dragging: () -> Bool = { NSEvent.pressedMouseButtons & 1 != 0 }
    var order: (NSPanel, Bool) -> Void = { p, on in if on { p.orderFrontRegardless() } else { p.orderOut(nil) } }
    private(set) var view: View?
    private(set) var shown = false
    static let closedKey = "nowPanelClosed"
    private var closedMemory: String?
    // The block hidden with the close button: the panel comes back with the next one, even after a restart.
    private(set) var closedBlock: String? {
        get { defaults.map { $0.string(forKey: NowPanel.closedKey) } ?? closedMemory }
        set { if let d = defaults { d.set(newValue, forKey: NowPanel.closedKey) } else { closedMemory = newValue } }
    }
    private(set) var draws = 0
    private var parts: [NSView] = []

    init(click: @escaping (String, String) -> Void) {
        self.click = click
        let rect = NSRect(x: 0, y: 0, width: NowPanel.width, height: 100)
        panel = QuietPanel(contentRect: rect, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: true)
        super.init()
        panel.isFloatingPanel = true
        panel.level = .floating
        panel.hidesOnDeactivate = false
        panel.canHide = false // stays when the app is hidden
        panel.isReleasedWhenClosed = false
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]
        panel.isMovableByWindowBackground = true
        panel.animationBehavior = .none
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.setAccessibilityLabel("Adesso")
        panel.contentView = CapturePanel.glass(rect)
        panel.delegate = self
        NotificationCenter.default.addObserver(self, selector: #selector(screensChanged(_:)),
                                               name: NSApplication.didChangeScreenParametersNotification, object: nil)
    }
    deinit { NotificationCenter.default.removeObserver(self) }

    // null hides the panel but keeps the closed block: it may be only an event in the middle of it.
    func set(_ raw: [String: Any]?) {
        guard let v = View(raw) else { view = nil; hide(); return }
        if closedBlock == v.blockId { view = v; return }
        if closedBlock != nil { closedBlock = nil }
        if shown && v == view { return }
        view = v
        draw(v)
        if !shown { shown = true; order(panel, true) }
    }
    func forget() { closedBlock = nil }
    private func hide() {
        guard shown else { return }
        shown = false
        order(panel, false)
    }

    // The top left corner, because the height follows the text.
    var saved: NSPoint? {
        get {
            let a = defaults.map { $0.array(forKey: NowPanel.defaultsKey) as? [Double] } ?? memory
            guard let p = a, p.count == 2, p.allSatisfy({ $0.isFinite }) else { return nil }
            return NSPoint(x: p[0], y: p[1])
        }
        set {
            let a = newValue.map { [Double($0.x), Double($0.y)] }
            if let d = defaults { d.set(a, forKey: NowPanel.defaultsKey) } else { memory = a }
        }
    }

    // The frame for the saved corner, inside the screen that holds most of it; otherwise the top right corner of the first screen.
    static func frame(topLeft: NSPoint?, size: NSSize, screens: [NSRect]) -> NSRect {
        guard let first = screens.first else { return NSRect(origin: .zero, size: size) }
        let corner = NSRect(x: first.maxX - size.width - margin, y: first.maxY - size.height - margin, width: size.width, height: size.height)
        guard let p = topLeft else { return corner }
        var f = NSRect(x: p.x, y: p.y - size.height, width: size.width, height: size.height)
        let area = { (s: NSRect) -> CGFloat in let i = s.intersection(f); return i.isNull ? 0 : i.width * i.height }
        guard let s = screens.max(by: { area($0) < area($1) }), area(s) > 0 else { return corner }
        f.origin.x = max(s.minX, min(f.minX, s.maxX - size.width))
        f.origin.y = min(s.maxY - size.height, max(f.minY, s.minY))
        return f
    }
    private func place(_ height: CGFloat) {
        let size = NSSize(width: NowPanel.width, height: height)
        if shown && dragging() {
            let f = panel.frame
            panel.setFrame(NSRect(x: f.minX, y: f.maxY - height, width: size.width, height: height), display: false)
        } else { panel.setFrame(NowPanel.frame(topLeft: saved, size: size, screens: screens()), display: false) }
        panel.invalidateShadow()
    }

    // Only a drag changes the saved position, not a monitor that goes away.
    func windowDidMove(_ n: Notification) {
        guard shown, dragging() else { return }
        saved = NSPoint(x: panel.frame.minX, y: panel.frame.maxY)
    }
    @objc func screensChanged(_ n: Notification) { if shown { place(panel.frame.height) } }

    private func label(_ s: String, _ size: CGFloat, _ weight: NSFont.Weight, _ color: NSColor, lines: Int) -> NSTextField {
        let l = NSTextField(wrappingLabelWithString: s)
        l.isSelectable = false // selectable text would take the focus and the drag
        l.font = NSFont.systemFont(ofSize: size, weight: weight)
        l.textColor = color
        l.maximumNumberOfLines = lines
        l.cell?.truncatesLastVisibleLine = true
        return l
    }
    private func button(_ title: String, _ action: String, strong: Bool = false) -> NSButton {
        let b = PanelButton(title: title, target: self, action: #selector(pressed(_:)))
        b.identifier = NSUserInterfaceItemIdentifier(action)
        b.isBordered = false
        b.refusesFirstResponder = true
        b.wantsLayer = true
        b.layer?.cornerRadius = 9
        b.layer?.cornerCurve = .continuous
        b.layer?.backgroundColor = NSColor(white: 1, alpha: strong ? 0.24 : 0.12).cgColor
        b.attributedTitle = NSAttributedString(string: title, attributes: [.font: NSFont.systemFont(ofSize: 13, weight: .medium),
                                                                           .foregroundColor: NSColor.white])
        return b
    }
    private func draw(_ v: View) {
        draws += 1
        parts.forEach { $0.removeFromSuperview() }
        parts = []
        let inner = NowPanel.width - 2 * NowPanel.side
        var y: CGFloat = 14 // from the top, flipped once the height is known
        var rows: [(NSView, NSRect)] = []
        func add(_ l: NSTextField, _ gap: CGFloat, _ x: CGFloat = 0, _ less: CGFloat = 0) {
            let w = inner - x - less
            let h = ceil(l.cell?.cellSize(forBounds: NSRect(x: 0, y: 0, width: w, height: 10000)).height ?? 0)
            y += gap
            rows.append((l, NSRect(x: NowPanel.side + x, y: y, width: w, height: h)))
            y += h
        }
        func buttons(_ list: [NSButton]) {
            y += 10
            let w = (inner - 8 * CGFloat(list.count - 1)) / CGFloat(list.count)
            for (i, b) in list.enumerated() { rows.append((b, NSRect(x: NowPanel.side + CGFloat(i) * (w + 8), y: y, width: w, height: 30))) }
            y += 30
        }
        let close = button("", "hide")
        close.image = NSImage(systemSymbolName: "xmark", accessibilityDescription: "Nascondi")?
            .withSymbolConfiguration(.init(pointSize: 10, weight: .semibold))
        close.imagePosition = .imageOnly
        close.contentTintColor = CapturePanel.muted
        close.layer?.cornerRadius = 11
        close.toolTip = "Nascondi fino al prossimo blocco"
        close.setAccessibilityLabel("Nascondi")
        rows.append((close, NSRect(x: NowPanel.width - 12 - 22, y: 12, width: 22, height: 22)))
        add(label(v.title, 15, .semibold, .white, lines: 3), 0, 0, 26)
        if !v.time.isEmpty { add(label(v.time, 12, .regular, CapturePanel.muted, lines: 1), 2) }
        for (i, t) in v.todo.enumerated() {
            let top = y + (i == 0 ? 10 : 5)
            let dot = label("•", 13, .regular, CapturePanel.muted, lines: 1)
            add(label(t, 13, .regular, .white, lines: 4), i == 0 ? 10 : 5, 12)
            rows.append((dot, NSRect(x: NowPanel.side, y: top, width: 12, height: 17)))
        }
        if !v.ask.isEmpty {
            add(label(v.ask, 13, .semibold, .white, lines: 2), 12)
            buttons([button("Fatto", "done", strong: true), button("Non finito", "open-task")])
        }
        if v.folder { buttons([button("Apri la cartella", "open")]) }
        if !v.next.isEmpty { add(label(v.next, 12, .regular, CapturePanel.muted, lines: 2), 10) }
        let height = y + 14
        place(height)
        for (x, f) in rows {
            x.frame = NSRect(x: f.minX, y: height - f.maxY, width: f.width, height: f.height)
            panel.contentView?.addSubview(x)
            parts.append(x)
        }
    }
    @objc func pressed(_ b: NSButton) {
        guard let v = view, let action = b.identifier?.rawValue else { return }
        if action == "hide" { closedBlock = v.blockId; hide() }
        click(action, action == "done" || action == "open-task" ? v.askId : v.blockId)
    }
}

// One copy a day in backups/<kind>-YYYY-MM-DD.json, the last 14 of each kind. Restoring is up to the page, with a normal save.
enum Backups {
    static let keep = 14
    static let kinds: Set<String> = ["state", "food", "gym"]
    static func isKind(_ k: String) -> Bool { kinds.contains(k) }

    // Missing means "state"; an unknown kind is nil.
    static func kind(of v: Any?) -> String? {
        guard let v = v, !(v is NSNull) else { return "state" }
        guard let s = v as? String, isKind(s) else { return nil }
        return s
    }
    static func pattern(_ kind: String) -> String { "^\(kind)-[0-9]{4}-[0-9]{2}-[0-9]{2}\\.json$" }
    static func dir(_ data: URL) -> URL { data.appendingPathComponent("backups", isDirectory: true) }
    static func file(_ date: String, _ data: URL, kind: String = "state") -> URL { dir(data).appendingPathComponent("\(kind)-\(date).json") }
    static func isName(_ n: String, kind: String = "state") -> Bool { isKind(kind) && n.range(of: pattern(kind), options: .regularExpression) != nil }

    static func names(_ data: URL, kind: String = "state") -> [String] {
        ((try? FileManager.default.contentsOfDirectory(atPath: dir(data).path)) ?? []).filter { isName($0, kind: kind) }.sorted()
    }

    @discardableResult static func prune(_ data: URL, kind: String = "state") -> Int {
        let all = names(data, kind: kind)
        guard all.count > keep else { return all.count }
        var left = all.count
        for n in all.prefix(all.count - keep) {
            if (try? FileManager.default.removeItem(at: dir(data).appendingPathComponent(n))) != nil { left -= 1 }
        }
        return left
    }

    // The first save of the day makes the copy. An error here does not make the save fail.
    static func afterSave(text: String, data: URL = dataDir, today: String = Day.today(), kind: String = "state") {
        guard isKind(kind) else { return }
        let f = file(today, data, kind: kind)
        guard !FileManager.default.fileExists(atPath: f.path) else { return }
        try? FileManager.default.createDirectory(at: dir(data), withIntermediateDirectories: true)
        if (try? text.write(to: f, atomically: true, encoding: .utf8)) != nil { prune(data, kind: kind) }
    }

    // Copies the current file now, over the copy of today.
    static func now(data: URL = dataDir, today: String = Day.today(), kind: String = "state") -> [String: Any] {
        guard isKind(kind) else { return ["ok": false, "error": "bad_kind", "date": today] }
        let src = data.appendingPathComponent("\(kind).json")
        guard let bytes = try? Data(contentsOf: src) else { return ["ok": false, "error": "no_\(kind)", "date": today] }
        do {
            try FileManager.default.createDirectory(at: dir(data), withIntermediateDirectories: true)
            try bytes.write(to: file(today, data, kind: kind), options: .atomic)
        } catch { return ["ok": false, "error": error.localizedDescription, "date": today] }
        return ["ok": true, "error": NSNull(), "date": today, "count": prune(data, kind: kind)]
    }

    static func list(data: URL = dataDir, kind: String = "state") -> [[String: Any]] {
        guard isKind(kind) else { return [] }
        let skip = kind.count + 1
        return names(data, kind: kind).reversed().map { n in
            let attrs = (try? FileManager.default.attributesOfItem(atPath: dir(data).appendingPathComponent(n).path)) ?? [:]
            return ["date": String(n.dropFirst(skip).dropLast(".json".count)),
                    "size": (attrs[.size] as? NSNumber)?.intValue ?? 0,
                    "mtimeMs": Day.ms(attrs[.modificationDate] as? Date)]
        }
    }

    static func read(_ date: String, data: URL = dataDir, kind: String = "state") -> String? {
        guard isKind(kind), Day.parse(date) != nil else { return nil }
        return try? String(contentsOf: file(date, data, kind: kind), encoding: .utf8)
    }
}

enum FoodsBase {
    static func load(resources: URL? = Bundle.main.resourceURL) -> [String: Any] {
        guard let res = resources else { return ["ok": false, "text": NSNull(), "error": "no_file"] }
        let f = res.appendingPathComponent("web", isDirectory: true).appendingPathComponent("foods.json")
        guard let t = try? String(contentsOf: f, encoding: .utf8) else { return ["ok": false, "text": NSNull(), "error": "no_file"] }
        return ["ok": true, "text": t, "error": NSNull()]
    }
}

// Open Food Facts, by name and by barcode. No cache, cookies or credentials, only the User-Agent and Accept headers.
enum OFF {
    static let searchBase = "https://search.openfoodfacts.org"
    static let worldBase = "https://world.openfoodfacts.org"
    static let fields = "code,product_name,product_name_it,brands,nutriments,serving_quantity,serving_size"
    static let userAgent = "OS27/1.0 (personal macOS app)"
    static let requestTimeout: TimeInterval = 10
    static let resourceTimeout: TimeInterval = 15
    static let maxBytes = 5 * 1024 * 1024
    // one request at a time for each op, main thread only
    static var searchBusy = false
    static var barcodeBusy = false

    // Invisible format characters come with text pasted from the web: they are dropped, control characters are refused.
    static func cleanQuery(_ q: String) -> String? {
        var u = String.UnicodeScalarView()
        u.append(contentsOf: q.unicodeScalars.filter { $0.properties.generalCategory != .format })
        let t = String(u).trimmingCharacters(in: .whitespacesAndNewlines)
        guard (1...100).contains(t.count), t.unicodeScalars.allSatisfy({ !(0...31).contains($0.value) && $0.value != 127 }) else { return nil }
        return t
    }

    static func cleanCode(_ c: String) -> String? {
        let t = c.trimmingCharacters(in: .whitespacesAndNewlines)
        guard (6...14).contains(t.count), t.unicodeScalars.allSatisfy({ $0.value >= 48 && $0.value <= 57 }) else { return nil }
        return t
    }
    static func digits(_ c: String) -> String { String(c.unicodeScalars.filter { $0.value >= 48 && $0.value <= 57 }.map(Character.init)) }
    static func searchURL(_ q: String, source: String, searchBase: String = searchBase, worldBase: String = worldBase) -> URL? {
        let e = Strava.encode(q)
        if source == "cgi" {
            return URL(string: worldBase + "/cgi/search.pl?search_terms=" + e
                       + "&search_simple=1&action=process&json=1&page_size=25&fields=" + fields)
        }
        return URL(string: searchBase + "/search?q=" + e + "&page_size=25&langs=it&fields=" + fields)
    }
    static func barcodeURL(_ code: String, worldBase: String = worldBase) -> URL? {
        URL(string: worldBase + "/api/v2/product/" + code + ".json?fields=" + fields)
    }
    static func request(_ url: URL, timeout: TimeInterval = requestTimeout) -> URLRequest {
        var r = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeout)
        r.httpMethod = "GET"
        r.httpShouldHandleCookies = false
        r.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        r.setValue("application/json", forHTTPHeaderField: "Accept")
        return r
    }
    static func reply(ok: Bool, status: Int, text: String?, error: String?) -> [String: Any] {
        ["ok": ok, "status": status, "text": text.map { $0 as Any } ?? NSNull(), "error": error.map { $0 as Any } ?? NSNull()]
    }

    // A GET that stops as soon as the reply is larger than limit.
    final class Fetch: NSObject, URLSessionDataDelegate {
        var data = Data()
        var status = 0
        var tooBig = false
        let limit: Int
        let done: ([String: Any]) -> Void
        init(limit: Int, done: @escaping ([String: Any]) -> Void) { self.limit = limit; self.done = done }
        func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
                        completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
            status = (response as? HTTPURLResponse)?.statusCode ?? 0
            if response.expectedContentLength > Int64(limit) { tooBig = true; completionHandler(.cancel); return }
            completionHandler(.allow)
        }
        func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive d: Data) {
            guard !tooBig else { return }
            if data.count + d.count > limit { tooBig = true; dataTask.cancel(); return }
            data.append(d)
        }
        func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
            session.finishTasksAndInvalidate()
            if tooBig { done(OFF.reply(ok: false, status: status, text: nil, error: "too_big")); return }
            if let e = error {
                let timedOut = (e as? URLError)?.code == .timedOut
                done(OFF.reply(ok: false, status: 0, text: nil, error: timedOut ? "timeout" : "network")); return
            }
            guard status > 0 else { done(OFF.reply(ok: false, status: 0, text: nil, error: "network")); return }
            let ok = (200..<300).contains(status)
            done(OFF.reply(ok: ok, status: status, text: String(decoding: data, as: UTF8.self), error: ok ? nil : "http"))
        }
    }

    static func fetch(_ url: URL, timeout: TimeInterval, resource: TimeInterval, done: @escaping ([String: Any]) -> Void) {
        let cfg = URLSessionConfiguration.ephemeral
        cfg.requestCachePolicy = .reloadIgnoringLocalCacheData
        cfg.urlCache = nil
        cfg.httpCookieStorage = nil
        cfg.httpShouldSetCookies = false
        cfg.httpCookieAcceptPolicy = .never
        cfg.urlCredentialStorage = nil
        cfg.timeoutIntervalForRequest = timeout
        cfg.timeoutIntervalForResource = resource
        let f = Fetch(limit: maxBytes) { r in DispatchQueue.main.async { done(r) } }
        let session = URLSession(configuration: cfg, delegate: f, delegateQueue: nil)
        session.dataTask(with: request(url, timeout: timeout)).resume()
    }
    static func search(q: String, source: String?, searchBase: String = searchBase, worldBase: String = worldBase,
                       timeout: TimeInterval = requestTimeout, resource: TimeInterval = resourceTimeout,
                       done: @escaping ([String: Any]) -> Void) {
        let src = source == "cgi" ? "cgi" : "search"
        let out = { (r: [String: Any]) -> [String: Any] in var o = r; o["source"] = src; return o }
        guard let clean = cleanQuery(q), let url = searchURL(clean, source: src, searchBase: searchBase, worldBase: worldBase) else {
            done(out(reply(ok: false, status: 0, text: nil, error: "bad_query"))); return
        }
        guard !searchBusy else { done(out(reply(ok: false, status: 0, text: nil, error: "busy"))); return }
        searchBusy = true
        fetch(url, timeout: timeout, resource: resource) { r in searchBusy = false; done(out(r)) }
    }
    static func barcode(code: String, worldBase: String = worldBase,
                        timeout: TimeInterval = requestTimeout, resource: TimeInterval = resourceTimeout,
                        done: @escaping ([String: Any]) -> Void) {
        guard let clean = cleanCode(code), let url = barcodeURL(clean, worldBase: worldBase) else {
            var o = reply(ok: false, status: 0, text: nil, error: "bad_code"); o["code"] = digits(code); done(o); return
        }
        let out = { (r: [String: Any]) -> [String: Any] in var o = r; o["code"] = clean; return o }
        guard !barcodeBusy else { done(out(reply(ok: false, status: 0, text: nil, error: "busy"))); return }
        barcodeBusy = true
        fetch(url, timeout: timeout, resource: resource) { r in barcodeBusy = false; done(out(r)) }
    }
}

// The phone Worker. phone.json is written by phone/setup.sh and holds host, macToken, phoneToken and syncKey. macToken only
// goes in the Authorization header; syncKey goes to the page (phoneKey) and into the pairing link.
enum Phone {
    static let paths: Set<String> = ["/api/briefing", "/api/inbox", "/api/inbox/ack", "/api/push/when", "/api/review",
                                    "/api/push/send", "/api/push/plan"]
    static let maxReply = 4 * 1024 * 1024
    static let briefingCtMax = 4 * ((65536 + 16 + 2) / 3) // 64 KB of text, encrypted, in base64: the limit of the Worker
    static var configFile: URL { ConfigFile.at("phone.json") }
    struct Secrets {
        let host: String, macToken: String, phoneToken: String, syncKey: String
        var base: String { "https://" + host }
    }

    // A DNS name such as name.example.com, without port or path. "https://" in front and "/" at the end are dropped.
    static func cleanHost(_ v: Any?) -> String? {
        guard var h = (v as? String)?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased(), h.count <= 253 else { return nil }
        if h.hasPrefix("https://") { h.removeFirst("https://".count) }
        if h.hasSuffix("/") { h.removeLast() }
        return h.range(of: "\\A([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])\\z", options: .regularExpression) != nil ? h : nil
    }
    static func isToken(_ s: String) -> Bool { s.range(of: "^[A-Za-z0-9_-]{32,128}$", options: .regularExpression) != nil }
    static func isB64(_ s: String, max: Int) -> Bool {
        !s.isEmpty && s.count <= max && s.range(of: "^[A-Za-z0-9_-]+$", options: .regularExpression) != nil
    }
    static func isInboxId(_ s: String) -> Bool { s.range(of: "^[0-9]{13}-[0-9]{4}$", options: .regularExpression) != nil }
    // 32 bytes in base64url.
    static func keyOk(_ s: String) -> Bool {
        guard s.range(of: "^[A-Za-z0-9_-]{43}$", options: .regularExpression) != nil else { return false }
        var b = s.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while b.count % 4 != 0 { b += "=" }
        return Data(base64Encoded: b)?.count == 32
    }

    static func read(_ file: URL = configFile) -> Secrets? {
        guard let o = ConfigFile.json(file, forbidden: ConfigFile.secret), let host = cleanHost(o["host"]),
              let mac = o["macToken"] as? String, let phone = o["phoneToken"] as? String, let key = o["syncKey"] as? String,
              isToken(mac), isToken(phone), mac != phone, keyOk(key) else { return nil }
        return Secrets(host: host, macToken: mac, phoneToken: phone, syncKey: key)
    }
    static func exists(_ file: URL = configFile) -> Bool { ConfigFile.exists(file) }
    static func readError(_ file: URL = configFile) -> String { exists(file) ? "bad_config" : "no_config" }

    // The link in the QR code. The fragment never reaches the server.
    static func pairLink(_ s: Secrets) -> String { s.base + "/#p=" + s.phoneToken + "." + s.syncKey }

    // Only the known paths, only on the host of base.
    static func request(_ method: String, _ path: String, body: Data?, token: String, base: String) -> URLRequest? {
        guard paths.contains(path), ["GET", "PUT", "POST"].contains(method), let u = URL(string: base + path),
              let b = URL(string: base), u.host == b.host, u.scheme == b.scheme else { return nil }
        var r = URLRequest(url: u, cachePolicy: .reloadIgnoringLocalAndRemoteCacheData, timeoutInterval: 20)
        r.httpMethod = method
        r.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        r.setValue("application/json", forHTTPHeaderField: "Accept")
        if let body = body { r.httpBody = body; r.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        return r
    }
    static func reply(ok: Bool, status: Int, text: String?, error: String?) -> [String: Any] {
        ["ok": ok, "status": status, "text": text.map { $0 as Any } ?? NSNull(), "error": error.map { $0 as Any } ?? NSNull()]
    }

    // Limited reply, no redirects: the header with the token must not go elsewhere.
    final class Fetch: NSObject, URLSessionDataDelegate {
        var data = Data(); var status = 0; var tooBig = false
        let limit: Int; let done: ([String: Any]) -> Void
        init(limit: Int, done: @escaping ([String: Any]) -> Void) { self.limit = limit; self.done = done }
        func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                        newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
            completionHandler(nil)
        }
        func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
                        completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
            status = (response as? HTTPURLResponse)?.statusCode ?? 0
            if response.expectedContentLength > Int64(limit) { tooBig = true; completionHandler(.cancel); return }
            completionHandler(.allow)
        }
        func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive d: Data) {
            guard !tooBig else { return }
            if data.count + d.count > limit { tooBig = true; dataTask.cancel(); return }
            data.append(d)
        }
        func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
            session.finishTasksAndInvalidate()
            if tooBig { done(Phone.reply(ok: false, status: status, text: nil, error: "too_big")); return }
            if error != nil || status == 0 { done(Phone.reply(ok: false, status: 0, text: nil, error: "network")); return }
            let ok = (200..<300).contains(status)
            done(Phone.reply(ok: ok, status: status, text: String(decoding: data, as: UTF8.self), error: ok ? nil : "http"))
        }
    }
    static func session(_ delegate: URLSessionDelegate, timeout: TimeInterval) -> URLSession {
        let cfg = URLSessionConfiguration.ephemeral
        cfg.requestCachePolicy = .reloadIgnoringLocalAndRemoteCacheData
        cfg.urlCache = nil
        cfg.httpCookieStorage = nil
        cfg.httpShouldSetCookies = false
        cfg.httpCookieAcceptPolicy = .never
        cfg.urlCredentialStorage = nil
        cfg.timeoutIntervalForRequest = timeout
        cfg.timeoutIntervalForResource = timeout + 10
        return URLSession(configuration: cfg, delegate: delegate, delegateQueue: nil)
    }

    // Call it on the main thread; done arrives on the main thread. base, if given, replaces the host of the file.
    static func send(_ method: String, _ path: String, body: [String: Any]?, base: String? = nil, file: URL = configFile,
                     done: @escaping ([String: Any]) -> Void) {
        let finish = { (r: [String: Any]) in DispatchQueue.main.async { done(r) } }
        DispatchQueue.global(qos: .utility).async {
            guard let s = read(file) else { finish(reply(ok: false, status: 0, text: nil, error: readError(file))); return }
            var data: Data? = nil
            if let b = body {
                guard JSONSerialization.isValidJSONObject(b), let d = try? JSONSerialization.data(withJSONObject: b) else {
                    finish(reply(ok: false, status: 0, text: nil, error: "bad_request")); return
                }
                data = d
            }
            guard let req = request(method, path, body: data, token: s.macToken, base: base ?? s.base) else {
                finish(reply(ok: false, status: 0, text: nil, error: "bad_request")); return
            }
            let f = Fetch(limit: maxReply, done: finish)
            session(f, timeout: 20).dataTask(with: req).resume()
        }
    }

    // The bodies are rebuilt here field by field, with the limits of the Worker.
    static func notifyBody(_ m: [String: Any]) -> [String: Any]? {
        guard let iv = m["iv"] as? String, let ct = m["ct"] as? String, isB64(iv, max: 32), isB64(ct, max: 2048) else { return nil }
        return ["iv": iv, "ct": ct]
    }
    // The notifications of the next hours, already encrypted by the page. An empty list clears the plan.
    static func planBody(_ m: [String: Any], now: Date = Date()) -> [String: Any]? {
        guard let list = m["items"] as? [[String: Any]], list.count <= 24 else { return nil }
        let ms = now.timeIntervalSince1970 * 1000, hour = 3_600_000.0
        var out: [[String: Any]] = []
        for it in list {
            guard let at = it["at"] as? NSNumber, CFGetTypeID(at) != CFBooleanGetTypeID(), at.doubleValue.rounded() == at.doubleValue,
                  at.doubleValue >= ms - hour, at.doubleValue <= ms + 50 * hour, var o = notifyBody(it) else { return nil }
            o["at"] = at.int64Value
            out.append(o)
        }
        return ["items": out]
    }
    static func briefingBody(_ m: [String: Any]) -> [String: Any]? {
        guard let iv = m["iv"] as? String, let ct = m["ct"] as? String, let ts = m["ts"] as? NSNumber,
              isB64(iv, max: 32), isB64(ct, max: briefingCtMax), ts.doubleValue.isFinite else { return nil }
        var o: [String: Any] = ["v": 1, "iv": iv, "ct": ct, "ts": ts]
        if m["notify"] as? Bool == true { o["notify"] = true }
        return o
    }
    static func ackBody(_ m: [String: Any]) -> [String: Any]? {
        guard let upTo = m["upTo"] as? String, isInboxId(upTo) else { return nil }
        var o: [String: Any] = ["upTo": upTo]
        if let ids = m["ids"] {
            guard let list = ids as? [String], list.count <= 200, list.allSatisfy(isInboxId) else { return nil }
            o["ids"] = list
        }
        return o
    }
    static func whenBody(_ m: [String: Any]) -> [String: Any]? {
        guard let h = m["hour"] as? Int, let mi = m["minute"] as? Int, (0...23).contains(h), (0...59).contains(mi) else { return nil }
        return ["hour": h, "minute": mi]
    }
    // Only the key of the week and three flags, never the text of the review.
    static func reviewBody(_ m: [String: Any]) -> [String: Any]? {
        guard let list = m["weeks"] as? [[String: Any]], (1...4).contains(list.count) else { return nil }
        var out: [[String: Any]] = []
        for w in list {
            guard let k = w["week"] as? String, k.range(of: "^[0-9]{4}-W(0[1-9]|[1-4][0-9]|5[0-3])$", options: .regularExpression) != nil,
                  let d = w["done"] as? NSNumber, CFGetTypeID(d) == CFBooleanGetTypeID() else { return nil }
            var o: [String: Any] = ["week": k, "done": d.boolValue]
            for f in ["mute", "muteMon"] {
                guard let mu = w[f] else { continue }
                guard let b = mu as? NSNumber, CFGetTypeID(b) == CFBooleanGetTypeID() else { return nil }
                o[f] = b.boolValue
            }
            out.append(o)
        }
        return ["weeks": out]
    }

    static func status(_ file: URL = configFile) -> [String: Any] {
        let s = read(file)
        return ["ok": true, "paired": s != nil, "config": exists(file), "host": s.map { $0.host as Any } ?? NSNull()]
    }
    static func key(_ file: URL = configFile) -> [String: Any] {
        guard let s = read(file) else { return ["ok": false, "error": readError(file)] }
        return ["ok": true, "key": s.syncKey]
    }

    // phone/setup.sh runs in Terminal, because wrangler may ask to log in.
    static func setupCommand(_ projectDir: String, reset: Bool) -> String {
        "cd " + CalendarAuth.shellQuote(projectDir + "/phone") + " && ./setup.sh" + (reset ? " --reset" : "")
    }
    static func setupScript(_ projectDir: String, reset: Bool) -> String {
        "tell application \"Terminal\"\nactivate\ndo script " + CalendarAuth.appleScriptString(setupCommand(projectDir, reset: reset)) + "\nend tell"
    }
    static func projectOk(_ dir: String) -> Bool { FileManager.default.isExecutableFile(atPath: dir + "/phone/setup.sh") }
    static func runSetup(reset: Bool, projectDir: String?, runner: (String) -> Int32) -> [String: Any] {
        guard let dir = SyncAgent.expand(projectDir), projectOk(dir) else { return ["ok": false, "error": "project_not_found"] }
        return runner(setupScript(dir, reset: reset)) == 0 ? ["ok": true, "terminal": true] : ["ok": false, "error": "osascript"]
    }

    // The pairing link when phone.json is ready, otherwise phone/setup.sh.
    static func setup(file: URL = configFile, projectDir: String? = nil, runner: (String) -> Int32 = CalendarAuth.osascript) -> [String: Any] {
        if let s = read(file) { return ["ok": true, "link": pairLink(s)] }
        var r = runSetup(reset: false, projectDir: projectDir, runner: runner)
        if r["ok"] as? Bool == true { r["ok"] = false; r["error"] = "setup_terminal" }
        return r
    }
    static func reset(projectDir: String? = nil, runner: (String) -> Int32 = CalendarAuth.osascript) -> [String: Any] {
        runSetup(reset: true, projectDir: projectDir, runner: runner)
    }
}

// An optional server with an OpenAI-compatible API. llm.json is {"url": "http://localhost:8080/v1/chat/completions",
// "model": "..."}, llm-key holds its key. It gets one captured sentence at a time, and only if both files are there.
enum LocalLLM {
    struct Server { let url: String; let model: String }
    static var configFile: URL { ConfigFile.at("llm.json") }
    static var keyFile: URL { ConfigFile.at("llm-key") }

    static func read(_ file: URL = configFile) -> Server? {
        guard let o = ConfigFile.json(file, forbidden: ConfigFile.settings), let url = ConfigFile.address(o["url"]),
              let model = (o["model"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines), (1...200).contains(model.count) else { return nil }
        return Server(url: url, model: model)
    }
    static func readKey(_ file: URL = keyFile) -> String? {
        ConfigFile.key(ConfigFile.data(file, forbidden: ConfigFile.secret).flatMap { String(data: $0, encoding: .utf8) })
    }
    static func body(model: String, system: String, user: String) -> [String: Any]? {
        guard !system.isEmpty, system.count <= 2000, !user.isEmpty, user.count <= 400 else { return nil }
        return ["model": model, "temperature": 0, "max_tokens": 300,
                "messages": [["role": "system", "content": system], ["role": "user", "content": user]]]
    }
    // choices[0].message.content
    static func content(_ text: String?) -> String? {
        guard let d = text?.data(using: .utf8), let o = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any],
              let ch = o["choices"] as? [[String: Any]], let msg = ch.first?["message"] as? [String: Any],
              let c = msg["content"] as? String else { return nil }
        return c
    }
    static func extract(system: String, user: String, file: URL = configFile, keyFile: URL = keyFile, timeout: TimeInterval = 60,
                        done: @escaping ([String: Any]) -> Void) {
        let finish = { (r: [String: Any]) in DispatchQueue.main.async { done(r) } }
        DispatchQueue.global(qos: .utility).async {
            guard let server = read(file) else { finish(["ok": false, "error": ConfigFile.exists(file) ? "bad_config" : "no_config"]); return }
            guard let key = readKey(keyFile) else { finish(["ok": false, "error": ConfigFile.exists(keyFile) ? "bad_config" : "no_key"]); return }
            guard let b = body(model: server.model, system: system, user: user), let data = try? JSONSerialization.data(withJSONObject: b),
                  let u = URL(string: server.url) else { finish(["ok": false, "error": "bad_request"]); return }
            var r = URLRequest(url: u, cachePolicy: .reloadIgnoringLocalAndRemoteCacheData, timeoutInterval: timeout)
            r.httpMethod = "POST"
            r.httpBody = data
            r.setValue("application/json", forHTTPHeaderField: "Content-Type")
            r.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
            let f = Phone.Fetch(limit: 256 * 1024) { res in
                if res["ok"] as? Bool == true, let c = content(res["text"] as? String) { finish(["ok": true, "text": c]) }
                else { finish(["ok": false, "error": (res["error"] as? String) ?? "bad_reply"]) }
            }
            Phone.session(f, timeout: timeout).dataTask(with: r).resume()
        }
    }
}

// Apple's on-device model (macOS 26). The page sends a kind and a text; instructions, schema and checks stay here. The text
// does not leave the Mac and is not logged. One request at a time, with a time limit.
enum LocalModel {
    typealias Done = ([String: Any]) -> Void
    static let limits: [String: Int] = ["ask": 300] // kind -> longest text
    static var timeout: TimeInterval = 12
    static var busy = false

    // ready, off (Apple Intelligence is off), not_ready (still downloading), no_model
    static func status() -> String {
        #if canImport(FoundationModels)
        if #available(macOS 26.0, *) {
            switch SystemLanguageModel.default.availability {
            case .available: return "ready"
            case .unavailable(.appleIntelligenceNotEnabled): return "off"
            case .unavailable(.modelNotReady): return "not_ready"
            case .unavailable: return "no_model"
            }
        }
        #endif
        return "no_model"
    }

    static func run(_ body: [String: Any], state: () -> String = LocalModel.status, done: @escaping Done) {
        func fail(_ e: String) { done(["ok": false, "error": e]) }
        guard let kind = body["kind"] as? String else { return fail("bad_request") }
        let st = state()
        if kind == "status" { return st == "ready" ? done(["ok": true, "kind": kind]) : fail(st) }
        let text = (body["text"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard let max = limits[kind], !text.isEmpty else { return fail("bad_request") }
        guard text.count <= max else { return fail("too_long") }
        guard st == "ready" else { return fail(st) }
        guard !busy else { return fail("busy") }
        #if canImport(FoundationModels)
        if #available(macOS 26.0, *) {
            busy = true
            let start = Date()
            var open = true
            let finish: Done = { r in // the second to arrive, reply or timeout, does not count
                guard open else { return }
                open = false
                busy = false
                done(r)
            }
            let task = Task.detached(priority: .userInitiated) {
                var r: [String: Any]
                do { r = ["ok": true, "kind": kind, "value": try await ask(text)] } catch { r = ["ok": false, "error": code(error)] }
                r["ms"] = Int(Date().timeIntervalSince(start) * 1000)
                let out = r
                DispatchQueue.main.async { finish(out) }
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + timeout) {
                guard open else { return }
                task.cancel()
                finish(["ok": false, "error": "timeout"])
            }
            return
        }
        #endif
        fail("no_model")
    }

    // "ask": which measure a question is about, when the rules of web/ask.js cannot tell. The list is Object.keys(ASK.MODEL).
    static let misure = ["studio", "sonno_punteggio", "sonno_ore", "ora_a_letto", "ora_sveglia", "passi", "battito", "umore", "peso", "kcal_totali", "proteine", "acqua", "palestra_sedute",
                         "esercizio_carico", "corsa_km", "schermo_tempo", "vo2max", "stress", "abitudine", "data_esame", "evento_calendario", "altro"]
    static let askRules = """
    Un'app registra solo queste cose, di una persona sola (chi scrive):
    studio (ore passate a studiare), sonno_punteggio, sonno_ore, ora_a_letto (quando va a dormire), ora_sveglia (quando si sveglia), passi (camminare), battito a riposo, umore (come si sente), peso, \
    kcal_totali della giornata, proteine della giornata, acqua della giornata, palestra_sedute (quante volte si allena), esercizio_carico (chili in un esercizio), corsa_km (correre), \
    schermo_tempo (telefono, computer, app), vo2max (fiato), stress, abitudine (lettura, mobilità, meditazione), data_esame, evento_calendario (appuntamenti).
    Leggi la domanda e di' quale voce chiede. Se chiede un'altra cosa, un'altra persona, un consiglio, un cibo o una bevanda precisa, soldi, voti, messaggi, sport diversi dalla corsa: misura = altro, sicuro = no.
    Esempi:
    «quanto ho dormicchiato ieri» = ore di sonno, sonno_ore, si
    «quanto ho passeggiato ieri» = passi fatti, passi, si
    «quante mele ho mangiato» = un cibo preciso, altro, no
    «quanto caffè ho bevuto» = una bevanda precisa, altro, no
    «quanto ha dormito Elio» = un'altra persona, altro, no
    «quanto dovrei bere» = un consiglio, altro, no
    «quanto ho speso al bar» = soldi, altro, no
    «quanto ho nuotato» = un altro sport, altro, no
    «quando ho il dentista» = un appuntamento, evento_calendario, si
    """
    #if canImport(FoundationModels)
    @available(macOS 26.0, *)
    static func askSchema() throws -> GenerationSchema {
        typealias D = DynamicGenerationSchema
        func field(_ n: String, _ d: String, _ s: D) -> D.Property { D.Property(name: n, description: d, schema: s) }
        let root = D(name: "Domanda", properties: [
            // answered first: writing down the question makes the choice more accurate
            field("chiede", "che cosa chiede la domanda, in tre o quattro parole", D(type: String.self)),
            field("misura", "la voce dell'elenco che è esattamente questa cosa; altro se non c'è", D(name: "Misura", anyOf: misure)),
            field("sicuro", "si solo se la voce scelta è esattamente la cosa chiesta", D(name: "Sicuro", anyOf: ["si", "no"]))
        ])
        return try GenerationSchema(root: root, dependencies: [])
    }

    // Swift 6.4 came with the SDK that renamed "sampling" to "samplingMode".
    @available(macOS 26.0, *)
    static var askOptions: GenerationOptions {
        #if compiler(>=6.4)
        return GenerationOptions(samplingMode: .greedy, maximumResponseTokens: 120)
        #else
        return GenerationOptions(sampling: .greedy, maximumResponseTokens: 120)
        #endif
    }

    @available(macOS 26.0, *)
    static func ask(_ text: String) async throws -> [String: Any] {
        let session = LanguageModelSession(instructions: askRules)
        let c = try await session.respond(to: text, schema: try askSchema(), options: askOptions).content
        func s(_ k: String) throws -> String { String(try c.value(String.self, forProperty: k).prefix(80)) }
        return ["misura": try s("misura"), "sicuro": try s("sicuro")]
    }

    // The error types differ between macOS versions, so the name of the case is read.
    @available(macOS 26.0, *)
    static func code(_ e: Error) -> String {
        if e is CancellationError { return "timeout" }
        let n = String(describing: e).lowercased()
        if n.contains("ratelimited") || n.contains("concurrentrequests") { return "busy" }
        if n.contains("guardrail") || n.contains("refusal") { return "refused" }
        if n.contains("assetsunavailable") { return "not_ready" }
        return "bad_reply"
    }
    #endif
}

// A folder under the home, nil for anything else. The path may come from a calendar invitation written by someone else, so
// only real folders are opened: an app, a package, a file or a link to one of them would be launched.
enum FolderOpen {
    static func url(_ raw: String?, home: String = NSHomeDirectory()) -> URL? {
        guard let r = raw?.trimmingCharacters(in: .whitespacesAndNewlines), !r.isEmpty, r.count <= 300 else { return nil }
        if r.unicodeScalars.contains(where: { $0.value < 0x20 || $0.value == 0x7f }) { return nil }
        if r.split(separator: "/").contains("..") { return nil }
        let p = ((r as NSString).expandingTildeInPath as NSString).standardizingPath
        guard p.hasPrefix("/") else { return nil }
        let h = (home as NSString).standardizingPath
        guard p.hasPrefix(h + "/"), p.count > h.count + 1 else { return nil }
        return URL(fileURLWithPath: p, isDirectory: true)
    }
}
extension FolderOpen {
    static func isFolder(_ url: URL) -> Bool {
        let u = url.resolvingSymlinksInPath()
        var dir: ObjCBool = false
        guard FileManager.default.fileExists(atPath: u.path, isDirectory: &dir), dir.boolValue else { return false }
        return u.pathExtension.lowercased() != "app" && !NSWorkspace.shared.isFilePackage(atPath: u.path)
    }
}

// Sounds are played here and not by an <audio> of the page: WebKit presents every <audio> to macOS as the thing now playing, and the
// play key of the keyboard repeated the last sound of 27 OS instead of starting the music. NSSound does not present itself.
// They start on a queue of their own: play() waits for the audio output (idle AirPods, up to half a second) and would freeze the window.
enum Sounds {
    static let queue = DispatchQueue(label: "sounds", qos: .userInitiated)
    private static var live: [NSSound] = [] // kept while they play; only used on queue
    // only the name of a file: small letters and _
    static func url(_ name: String) -> URL? {
        guard (1...24).contains(name.utf8.count), name.utf8.allSatisfy({ (97...122).contains($0) || $0 == 95 }) else { return nil }
        return Bundle.main.resourceURL?.appendingPathComponent("web/sounds/\(name).mp3")
    }
    // the length in ms, nil if it does not play
    static func play(_ name: String, volume: Double) -> Int? {
        live.removeAll { !$0.isPlaying }
        guard let u = url(name), let s = NSSound(contentsOf: u, byReference: true) else { return nil }
        s.volume = Float(min(1, max(0, volume)))
        guard s.play() else { return nil }
        live.append(s)
        return Int((s.duration * 1000).rounded(.up))
    }
}

final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, let body = message.body as? [String: Any], let op = body["op"] as? String else {
            replyHandler(nil, "bad message"); return
        }
        let delegate = NSApp.delegate as? AppDelegate
        switch op {
        case "load":
            guard let k = (body["key"] as? String).flatMap(safeKey) else { replyHandler(nil, "bad key"); return }
            let bak = (body["bak"] as? Bool) ?? false
            let r = DataFile.load(k, bak: bak)
            replyHandler(r.text, r.error)
        case "save":
            guard let k = (body["key"] as? String).flatMap(safeKey), let v = body["value"] as? String else {
                replyHandler(nil, "bad save"); return
            }
            do {
                try DataFile.save(k, v)
                replyHandler(true, nil)
            } catch { replyHandler(nil, error.localizedDescription) }
        case "notify":
            let title = body["title"] as? String ?? appName, text = body["body"] as? String ?? ""
            let id = body["id"] as? String ?? "", silent = (body["silent"] as? Bool) ?? false
            Notifier.send(title: title, body: text, id: id, silent: silent, actions: Notifier.cleanActions(body["actions"]))
            replyHandler(true, nil)
        case "panel":
            delegate?.setPanel(body["view"] as? [String: Any], forget: body["forget"] as? Bool == true)
            replyHandler(true, nil)
        case "status":
            let t = body["text"] as? String ?? ""
            delegate?.setStatus(t)
            if let h = body["hint"] as? String, !h.isEmpty { CapturePanel.ghost = String(h.prefix(80)) }
            replyHandler(true, nil)
        case "menu":
            let items = body["items"] as? [[String: Any]] ?? []
            delegate?.setMenuItems(items)
            replyHandler(true, nil)
        case "vaultRoot":
            // without "path" it only reports; an empty path turns the vault off
            if let p = (body["path"] as? String)?.trimmingCharacters(in: .whitespaces) {
                Vault.root = (p as NSString).expandingTildeInPath
            }
            let root = Vault.root
            vaultQueue.async {
                let r: [String: Any] = ["path": root, "exists": Vault.rootExists]
                DispatchQueue.main.async { replyHandler(r, nil) }
            }
        case "vaultPick":
            guard let d = delegate else { replyHandler(nil, "no window"); return }
            d.pickVaultFolder { path in
                let root = path ?? Vault.root
                vaultQueue.async {
                    let r: [String: Any] = ["path": root, "exists": Vault.rootExists, "picked": path != nil]
                    DispatchQueue.main.async { replyHandler(r, nil) }
                }
            }
        case "vaultRead":
            guard let rel = body["path"] as? String else { replyHandler(nil, "percorso non valido"); return }
            guard !Vault.root.isEmpty else { replyHandler(["exists": false, "text": "", "mtimeMs": NSNull()], nil); return }
            vaultQueue.async {
                let reply = { (r: Any?, e: String?) in DispatchQueue.main.async { replyHandler(r, e) } }
                guard let url = Vault.resolve(rel) else { reply(nil, "percorso non valido"); return }
                guard Vault.rootExists else { reply(nil, "cartella del vault non trovata"); return }
                if !FileManager.default.fileExists(atPath: url.path) { reply(["exists": false, "text": "", "mtimeMs": NSNull()], nil); return }
                do {
                    let t = try String(contentsOf: url, encoding: .utf8)
                    let attrs = (try? FileManager.default.attributesOfItem(atPath: url.path)) ?? [:]
                    reply(["exists": true, "text": t, "mtimeMs": Day.ms(attrs[.modificationDate] as? Date)], nil)
                } catch { reply(nil, error.localizedDescription) }
            }
        case "vaultWrite":
            guard let rel = body["path"] as? String, let text = body["text"] as? String else {
                replyHandler(nil, "percorso non valido"); return
            }
            guard !Vault.root.isEmpty else { replyHandler(false, nil); return } // vault off: nothing written
            vaultQueue.async {
                let reply = { (r: Any?, e: String?) in DispatchQueue.main.async { replyHandler(r, e) } }
                guard let url = Vault.resolve(rel) else { reply(nil, "percorso non valido"); return }
                guard Vault.rootExists else { reply(nil, "cartella del vault non trovata"); return }
                do {
                    try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
                    try text.write(to: url, atomically: true, encoding: .utf8)
                    reply(true, nil)
                } catch { reply(nil, error.localizedDescription) }
            }
        case "login":
            if let on = body["on"] as? Bool { LoginItem.set(on); delegate?.refreshLoginItems() }
            replyHandler(LoginItem.enabled, nil)
        case "reveal":
            NSWorkspace.shared.activateFileViewerSelecting([dataDir])
            replyHandler(true, nil)
        case "show":
            delegate?.showWindow()
            replyHandler(true, nil)
        case "ready":
            delegate?.pageDidBecomeReady()
            replyHandler(true, nil)

        // from here on an expected failure answers {ok: false, error}, it is not a rejection
        case "stravaDays":
            Strava.days(from: body["from"] as? String ?? "", to: body["to"] as? String ?? "") { replyHandler($0, nil) }
        case "stravaRun":
            Strava.run(id: body["id"] as? String ?? "") { replyHandler($0, nil) }
        case "stravaAuth":
            Strava.openAuth { replyHandler($0, nil) }
        case "garminLoad":
            replyHandler(Garmin.load(), nil)
        case "garminAgent":
            let on = body["on"] as? Bool, dir = body["projectDir"] as? String
            agentQueue.async {
                let r = GarminAgent.apply(on: on, projectDir: dir)
                DispatchQueue.main.async { replyHandler(r, nil) }
            }
        case "garminKick":
            agentQueue.async {
                let r = GarminAgent.kick()
                DispatchQueue.main.async { replyHandler(r, nil) }
            }

        case "agendaLoad":
            replyHandler(Agenda.load(), nil)
        case "agendaAgent":
            let on = body["on"] as? Bool, dir = body["projectDir"] as? String
            agentQueue.async {
                let r = AgendaAgent.apply(on: on, projectDir: dir)
                DispatchQueue.main.async { replyHandler(r, nil) }
            }
        case "agendaKick":
            agentQueue.async {
                let r = AgendaAgent.kick()
                DispatchQueue.main.async { replyHandler(r, nil) }
            }

        case "backup":
            guard let kind = Backups.kind(of: body["kind"]) else { replyHandler(["ok": false, "error": "bad_kind"], nil); return }
            replyHandler(Backups.now(kind: kind), nil)
        case "listBackups":
            guard let kind = Backups.kind(of: body["kind"]) else { replyHandler([Any](), nil); return }
            replyHandler(Backups.list(kind: kind), nil)
        case "readBackup":
            guard let kind = Backups.kind(of: body["kind"]) else { replyHandler(nil, nil); return }
            replyHandler(Backups.read(body["date"] as? String ?? "", kind: kind), nil)

        case "foodsBase":
            DispatchQueue.global(qos: .userInitiated).async {
                let r = FoodsBase.load()
                DispatchQueue.main.async { replyHandler(r, nil) }
            }
        case "offSearch":
            OFF.search(q: body["q"] as? String ?? "", source: body["source"] as? String) { replyHandler($0, nil) }
        case "offBarcode":
            OFF.barcode(code: body["code"] as? String ?? "") { replyHandler($0, nil) }

        case "hotkey":
            guard let combo = body["combo"] as? String else { replyHandler(Hotkey.status(), nil); return }
            replyHandler(Hotkey.set(combo), nil)
        case "calendarCreate":
            calendarQueue.async {
                let r = CalendarWrite.create(body, projectDir: CalendarWrite.liveProjectDir())
                DispatchQueue.main.async { replyHandler(r, nil) }
            }
        case "calendarAuth":
            calendarQueue.async {
                let r = CalendarAuth.open(projectDir: CalendarWrite.liveProjectDir())
                DispatchQueue.main.async { replyHandler(r, nil) }
            }

        case "mailAgent":
            let on = body["on"] as? Bool, dir = body["projectDir"] as? String
            agentQueue.async {
                let r = MailAgent.apply(on: on, projectDir: dir)
                DispatchQueue.main.async { replyHandler(r, nil) }
            }
        case "mailUnlink":
            agentQueue.async {
                let r = MailAgent.unlink()
                DispatchQueue.main.async { replyHandler(r, nil) }
            }
        case "mailAuth":
            calendarQueue.async {
                let r = CalendarAuth.open(projectDir: CalendarWrite.liveProjectDir(), file: "gmail_auth.py")
                DispatchQueue.main.async { replyHandler(r, nil) }
            }

        case "phoneStatus":
            replyHandler(Phone.status(), nil)
        case "phoneKey":
            replyHandler(Phone.key(), nil)
        case "phoneSetup":
            calendarQueue.async {
                let r = Phone.setup(projectDir: CalendarWrite.liveProjectDir())
                DispatchQueue.main.async { replyHandler(r, nil) }
            }
        case "phoneReset":
            calendarQueue.async {
                let r = Phone.reset(projectDir: CalendarWrite.liveProjectDir())
                DispatchQueue.main.async { replyHandler(r, nil) }
            }
        case "phoneSync":
            guard let b = Phone.briefingBody(body) else { replyHandler(Phone.reply(ok: false, status: 0, text: nil, error: "bad_request"), nil); return }
            Phone.send("PUT", "/api/briefing", body: b) { replyHandler($0, nil) }
        case "phoneNotify":
            guard let b = Phone.notifyBody(body) else { replyHandler(Phone.reply(ok: false, status: 0, text: nil, error: "bad_request"), nil); return }
            Phone.send("POST", "/api/push/send", body: b) { replyHandler($0, nil) }
        case "phonePlan":
            guard let b = Phone.planBody(body) else { replyHandler(Phone.reply(ok: false, status: 0, text: nil, error: "bad_request"), nil); return }
            Phone.send("PUT", "/api/push/plan", body: b) { replyHandler($0, nil) }
        case "phonePull":
            Phone.send("GET", "/api/inbox", body: nil) { replyHandler($0, nil) }
        case "phoneAck":
            guard let b = Phone.ackBody(body) else { replyHandler(Phone.reply(ok: false, status: 0, text: nil, error: "bad_request"), nil); return }
            Phone.send("POST", "/api/inbox/ack", body: b) { replyHandler($0, nil) }
        case "phoneWhen":
            guard let b = Phone.whenBody(body) else { replyHandler(Phone.reply(ok: false, status: 0, text: nil, error: "bad_request"), nil); return }
            Phone.send("PUT", "/api/push/when", body: b) { replyHandler($0, nil) }
        case "phoneReview":
            guard let b = Phone.reviewBody(body) else { replyHandler(Phone.reply(ok: false, status: 0, text: nil, error: "bad_request"), nil); return }
            Phone.send("PUT", "/api/review", body: b) { replyHandler($0, nil) }
        case "openFolder":
            guard let url = FolderOpen.url(body["path"] as? String) else {
                replyHandler(["ok": false, "error": "bad_path"], nil); return
            }
            let ok = FolderOpen.isFolder(url) && NSWorkspace.shared.open(url)
            replyHandler(ok ? ["ok": true] : ["ok": false, "error": "not_opened"], nil)
        case "sound":
            let name = body["name"] as? String ?? "", volume = (body["volume"] as? NSNumber)?.doubleValue ?? 0
            Sounds.queue.async {
                let ms = Sounds.play(name, volume: volume)
                DispatchQueue.main.async { replyHandler(ms.map { ["ok": true, "ms": $0] } ?? ["ok": false, "error": "no_sound"], nil) }
            }
        case "localModel":
            LocalModel.run(body) { replyHandler($0, nil) }
        case "llmExtract":
            LocalLLM.extract(system: body["system"] as? String ?? "", user: body["user"] as? String ?? "") { replyHandler($0, nil) }
        default:
            replyHandler(nil, "unknown op")
        }
    }
}

// Notifications. The permission is read at every send, because it can change while the app is open; if it was denied the
// notification goes through osascript, without buttons.
enum Notifier {
    struct Item { let title: String; let body: String; let id: String; let silent: Bool; var actions: [String] = [] }
    static var waiting: [Item] = []
    static func setup() {
        UNUserNotificationCenter.current().setNotificationCategories(categories)
        ask()
    }

    // The buttons. A category for every combination, registered at launch.
    static let actionTitles: [(id: String, title: String)] = [("open", "Apri la cartella"), ("done", "Fatto"), ("open-task", "Non finito"),
                                                              ("yes", "Sì"), ("no", "No")]
    static func cleanActions(_ v: Any?) -> [String] {
        let asked = (v as? [Any] ?? []).compactMap { $0 as? String }
        return actionTitles.map { $0.id }.filter(asked.contains)
    }
    static func categoryId(_ actions: [String]) -> String { "adesso:" + actions.joined(separator: "+") }
    static var categories: Set<UNNotificationCategory> {
        Set((1..<(1 << actionTitles.count)).map { mask in
            let on = actionTitles.enumerated().filter { mask & (1 << $0.offset) != 0 }.map { $0.element }
            return UNNotificationCategory(identifier: categoryId(on.map { $0.id }),
                                          actions: on.map { UNNotificationAction(identifier: $0.id, title: $0.title, options: []) },
                                          intentIdentifiers: [], options: [])
        })
    }

    // "" for a click on the body, nil when there is nothing to do.
    static func action(_ identifier: String) -> String? {
        if identifier == UNNotificationDefaultActionIdentifier { return "" }
        return actionTitles.contains { $0.id == identifier } ? identifier : nil
    }

    // Only a click on the body brings the window forward, and not for the start of a block, which opens its folder.
    static func showsWindow(_ id: String, _ action: String) -> Bool { action.isEmpty && !id.hasPrefix("blk:") }
    static func ask() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { ok, _ in
            DispatchQueue.main.async {
                let items = waiting; waiting = []
                items.forEach { ok ? post($0) : osascript($0) }
            }
        }
    }

    static func send(title: String, body: String, id: String = "", silent: Bool = false, actions: [String] = []) {
        let it = Item(title: title, body: body, id: id, silent: silent, actions: actions)
        UNUserNotificationCenter.current().getNotificationSettings { st in
            DispatchQueue.main.async {
                switch st.authorizationStatus {
                case .denied: osascript(it)
                case .notDetermined: waiting.append(it); ask()
                default: post(it)
                }
            }
        }
    }
    static func post(_ it: Item) { UNUserNotificationCenter.current().add(request(it)) }

    // The same id replaces the previous notification. silent: the page plays its own sound.
    static func request(_ it: Item) -> UNNotificationRequest {
        let c = UNMutableNotificationContent(); c.title = it.title; c.body = it.body
        c.sound = it.silent ? nil : .default
        if !it.id.isEmpty {
            c.userInfo = ["id": it.id]
            if !it.actions.isEmpty { c.categoryIdentifier = categoryId(it.actions) }
        }
        return UNNotificationRequest(identifier: it.id.isEmpty ? UUID().uuidString : it.id, content: c, trigger: nil)
    }

    static func script(_ it: Item) -> String {
        let esc = { (x: String) in x.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"") }
        return "display notification \"\(esc(it.body))\" with title \"\(esc(it.title))\""
    }
    static func osascript(_ it: Item) {
        let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/bin/osascript")
        p.arguments = ["-e", script(it)]
        try? p.run()
    }
}

// Start at login: a LaunchAgent that opens the app hidden.
enum LoginItem {
    static let label = "local.os27.login"
    static var url: URL { FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/LaunchAgents/\(label).plist") }
    static var enabled: Bool { FileManager.default.fileExists(atPath: url.path) }
    static func set(_ on: Bool) {
        if on {
            let plist: [String: Any] = ["Label": label, "RunAtLoad": true,
                                        "ProgramArguments": ["/usr/bin/open", "-g", "-a", Bundle.main.bundlePath, "--args", "--hidden"]]
            try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            (plist as NSDictionary).write(to: url, atomically: true)
        } else { try? FileManager.default.removeItem(at: url) }
    }
}

// Where the window can be dragged. The page takes every click and the title is hidden: only the top 10 px are left and, with
// the wide sidebar (from 1100 px, see web/styles.css), its head next to the window buttons.
final class DragStrip: NSView {
    override var isFlipped: Bool { true }
    override func hitTest(_ point: NSPoint) -> NSView? {
        let p = superview.map { convert(point, from: $0) } ?? point
        let head = bounds.width >= 1100 && p.x > 84 && p.x < 222
        return bounds.contains(p) && (p.y < 10 || head) ? self : nil
    }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    // double click: what System Settings says for title bars
    override func mouseDown(with event: NSEvent) {
        guard event.clickCount == 2 else { window?.performDrag(with: event); return }
        switch UserDefaults.standard.string(forKey: "AppleActionOnDoubleClick") {
        case "None": break
        case "Minimize": window?.performMiniaturize(nil)
        default: window?.performZoom(nil)
        }
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, NSWindowDelegate,
                         UNUserNotificationCenterDelegate, NSMenuDelegate {
    var statusItem: NSStatusItem!
    var tickTimer: Timer?
    var lastTick = Date.distantPast
    var titleTimer = false // a stopwatch is running in the title, or in the menu: tick faster
    var menuTimer = false
    var window: NSWindow!
    var web: WKWebView!
    let bridge = Bridge()
    var menuItemsFromJS: [[String: Any]] = []
    let statusMenu = NSMenu()
    var jsMenuItems: [NSMenuItem] = []
    var jsMenuShape: [String] = [] // "kind|id" of every item: unchanged means update in place
    var statusLogin: NSMenuItem?
    var appMenuLogin: NSMenuItem?
    var pageReady = false // window.app is there (op "ready")
    var pendingClicks: [String] = [] // clicks that arrived before
    var quitReplied = false

    lazy var capture: CapturePanel = CapturePanel { [weak self] text, done in
        guard let self = self else { done(nil); return }
        self.sendCapture(text, done)
    }
    var nowPanel: NowPanel?

    let page = Bundle.main.resourceURL!.appendingPathComponent("web/index.html")

    func applicationDidFinishLaunching(_ n: Notification) {
        buildMainMenu()
        let cfg = WKWebViewConfiguration()
        cfg.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "host")
        startupScript(cfg.userContentController)
        cfg.preferences.setValue(true, forKey: "developerExtrasEnabled")
        // the page keeps working while the window is closed or hidden
        if #available(macOS 14.0, *) { cfg.preferences.inactiveSchedulingPolicy = .none }
        web = WKWebView(frame: .zero, configuration: cfg)
        web.uiDelegate = self
        web.navigationDelegate = self
        if #available(macOS 13.3, *) { web.isInspectable = true }

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1180, height: 820),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                          backing: .buffered, defer: false)
        window.title = appName
        window.titlebarAppearsTransparent = true
        window.titleVisibility = .hidden
        window.titlebarSeparatorStyle = .none
        // an empty toolbar puts the window buttons inside the sidebar; it is 52 px high, like the sidebar head in the page
        let bar = NSToolbar(identifier: "OS27Main")
        bar.allowsUserCustomization = false
        window.toolbar = bar
        window.toolbarStyle = .unified
        window.minSize = NSSize(width: 760, height: 560)
        window.contentView = web
        let strip = DragStrip(frame: NSRect(x: 0, y: 0, width: web.bounds.width, height: 52))
        strip.autoresizingMask = [.width, .maxYMargin]
        web.addSubview(strip)
        // dark from the start, with the night blue of the page: no flash at launch
        NSApp.appearance = NSAppearance(named: .darkAqua)
        window.backgroundColor = NSColor(srgbRed: 0x13 / 255.0, green: 0x21 / 255.0, blue: 0x3a / 255.0, alpha: 1)
        web.setValue(false, forKey: "drawsBackground")
        if !window.setFrameUsingName("OS27Main") { window.center() }
        window.setFrameAutosaveName("OS27Main")
        window.delegate = self
        window.isReleasedWhenClosed = false
        // reopened by a notification button: answer without showing the window
        let launch = n.userInfo?[NSApplication.launchUserNotificationUserInfoKey] as? UNNotificationResponse
        let quiet = launch.map { !Notifier.showsWindow($0.notification.request.content.userInfo["id"] as? String ?? "",
                                                       Notifier.action($0.actionIdentifier) ?? "hide") } ?? false
        let hidden = quiet || CommandLine.arguments.contains("--hidden")
        if !hidden { window.makeKeyAndOrderFront(nil) }
        buildStatusItem()
        _ = Hotkey.start { [weak self] in self?.openCapture() }
        UNUserNotificationCenter.current().delegate = self
        Notifier.setup()
        // the page decides notifications, change of day and title. .common: it also runs while the menu is open
        let t = Timer(timeInterval: 5, repeats: true) { [weak self] _ in self?.maybeTick() }
        t.tolerance = 1
        RunLoop.main.add(t, forMode: .common)
        tickTimer = t
        NSWorkspace.shared.notificationCenter.addObserver(self, selector: #selector(didWake(_:)),
                                                          name: NSWorkspace.didWakeNotification, object: nil)
        NSWorkspace.shared.notificationCenter.addObserver(self, selector: #selector(accessibilityChanged(_:)),
                                                          name: NSWorkspace.accessibilityDisplayOptionsDidChangeNotification, object: nil)
        web.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
        if !hidden { NSApp.activate(ignoringOtherApps: true) }
    }

    // Closing the window hides it: the app stays in the menu bar.
    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { false }
    // Before quitting the page saves the field being edited, for 2 s at most.
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard let web = web, pageReady else { return .terminateNow }
        quitReplied = false
        let finish = { [weak self] in
            guard let self = self, !self.quitReplied else { return }
            self.quitReplied = true
            NSApp.reply(toApplicationShouldTerminate: true)
        }
        web.callAsyncJavaScript("if (window.app && window.app.flush) { await window.app.flush(); } return true;",
                                arguments: [:], in: nil, in: .page) { _ in DispatchQueue.main.async(execute: finish) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2, execute: finish)
        return .terminateLater
    }
    func windowShouldClose(_ sender: NSWindow) -> Bool { sender.orderOut(nil); return false }
    // In full screen the empty toolbar would cover the page.
    func window(_ window: NSWindow, willUseFullScreenPresentationOptions proposed: NSApplication.PresentationOptions) -> NSApplication.PresentationOptions {
        proposed.contains(.autoHideMenuBar) ? proposed.union(.autoHideToolbar) : proposed
    }
    func applicationShouldHandleReopen(_ s: NSApplication, hasVisibleWindows: Bool) -> Bool { showWindow(); return true }
    @objc func showWindow() { window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true) }
    @objc func openToday() {
        showWindow()
        callJS("window.app && window.app.showToday && window.app.showToday()")
    }

    @objc func openCapture() { capture.open() }
    // window.app.capture(text), its reply reduced to plain values
    func sendCapture(_ text: String, _ done: @escaping ([String: Any]?) -> Void) {
        guard let web = web, pageReady else { done(["ok": false, "error": "\(appName) non è ancora pronta"]); return }
        let js = "if (!window.app || typeof window.app.capture !== 'function') return {ok: false, error: 'cattura non disponibile'};" +
            " const r = await window.app.capture(text);" +
            " if (!r || typeof r !== 'object') return {ok: false, error: 'nessuna risposta'};" +
            " const o = {ok: r.ok === true, said: r.said == null ? null : String(r.said), error: r.error == null ? null : String(r.error)};" +
            " if (r.answer) o.answer = JSON.parse(JSON.stringify(r.answer));" +
            " return o;"
        web.callAsyncJavaScript(js, arguments: ["text": text], in: nil, in: .page) { result in
            switch result {
            case .success(let v): done(v as? [String: Any])
            case .failure: done(["ok": false, "error": "errore nella pagina"])
            }
        }
    }

    func callJS(_ js: String) { web?.evaluateJavaScript("void (" + js + ")") } // void: the result may not be serialisable

    // Every minute, every 10 s while a stopwatch runs, on wake and when the menu opens.
    func maybeTick() {
        let gap = Date().timeIntervalSince(lastTick)
        if gap >= 59 || ((titleTimer || menuTimer) && gap >= 10) { tick() }
    }
    func tick() {
        lastTick = Date()
        callJS("window.app && window.app.tick && window.app.tick()")
    }
    @objc func didWake(_ n: Notification) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { self.tick() }
    }

    // «Reduce transparency» or «Increase contrast»: the page uses opaque cards.
    var systemOpaque: Bool {
        NSWorkspace.shared.accessibilityDisplayShouldReduceTransparency || NSWorkspace.shared.accessibilityDisplayShouldIncreaseContrast
    }
    // Runs before the page; set again at every change, so a reload starts right.
    func startupScript(_ ucc: WKUserContentController) {
        let opaco = systemOpaque ? "document.documentElement.classList.add('opaco');" : ""
        ucc.removeAllUserScripts()
        ucc.addUserScript(WKUserScript(source: "window.__AB_NATIVE__=true;document.documentElement.classList.add('native');" + opaco,
                                       injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }
    @objc func accessibilityChanged(_ n: Notification) {
        DispatchQueue.main.async {
            let on = self.systemOpaque ? "true" : "false"
            if let web = self.web { self.startupScript(web.configuration.userContentController) }
            self.callJS("window.app && window.app.opaco ? window.app.opaco(" + on + ") : document.documentElement.classList.toggle('opaco', " + on + ")")
        }
    }
    func menuWillOpen(_ menu: NSMenu) { if menu === statusMenu { tick() } }

    func userNotificationCenter(_ c: UNUserNotificationCenter, willPresent n: UNNotification,
                                withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) {
        done([.banner, .list, .sound])
    }
    func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse,
                                withCompletionHandler done: @escaping () -> Void) {
        let id = r.notification.request.content.userInfo["id"] as? String ?? ""
        if let action = Notifier.action(r.actionIdentifier) {
            DispatchQueue.main.async { self.openNotification(id, action) }
        }
        done()
    }
    func openNotification(_ id: String, _ action: String = "") {
        if Notifier.showsWindow(id, action) { showWindow() }
        deliverClick("window.app && (window.app.notificationClick ? window.app.notificationClick(\(jsString(id)), \(jsString(action)))" +
                     " : window.app.showToday && window.app.showToday())")
    }
    // A click can start the app: it waits for "ready".
    func deliverClick(_ js: String) {
        if pageReady { callJS(js) } else { pendingClicks.append(js) }
    }

    func setPanel(_ view: [String: Any]?, forget: Bool = false) {
        if nowPanel == nil {
            if view == nil && !forget { return }
            nowPanel = NowPanel { [weak self] action, id in
                self?.deliverClick("window.app && window.app.panelClick && window.app.panelClick(\(jsString(action)), \(jsString(id)))")
            }
        }
        if forget { nowPanel?.forget() }
        nowPanel?.set(view)
    }
    func pageDidBecomeReady() {
        pageReady = true
        let clicks = pendingClicks
        pendingClicks = []
        clicks.forEach(callJS)
    }
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) { pageReady = false }
    // The page crashed. All the logic is there: load it again.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        pageReady = false
        webView.reload()
    }

    func buildStatusItem() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        statusItem.button?.title = appName
        statusItem.button?.font = NSFont.monospacedDigitSystemFont(ofSize: 12, weight: .medium)
        statusMenu.autoenablesItems = false
        statusMenu.delegate = self
        statusItem.menu = statusMenu
        rebuildStatusMenu()
    }

    func setStatus(_ t: String) {
        DispatchQueue.main.async {
            self.titleTimer = t.unicodeScalars.first == "\u{23F1}" // the stopwatch symbol
            self.statusItem?.button?.title = t.isEmpty ? appName : t
        }
    }
    func setMenuItems(_ items: [[String: Any]]) {
        DispatchQueue.main.async {
            self.menuItemsFromJS = items
            self.menuTimer = items.contains { ($0["kind"] as? String) == "timer" && (($0["title"] as? String) ?? "").unicodeScalars.first == "\u{25A0}" }
            self.rebuildStatusMenu()
        }
    }

    // Items from the page: check, open and timer can be clicked, info cannot, header, sep. "symbol" is an SF Symbol. A click
    // calls window.app.menuClick(id). The fixed items follow.
    func menuShape(_ it: [String: Any]) -> String { "\(it["kind"] as? String ?? "check")|\(it["id"] as? String ?? "")" }
    func makeMenuItem(_ it: [String: Any]) -> NSMenuItem {
        let kind = it["kind"] as? String ?? "check"
        if kind == "sep" { return .separator() }
        let title = it["title"] as? String ?? ""
        if kind == "header" {
            if #available(macOS 14.0, *) { return NSMenuItem.sectionHeader(title: title) }
            let h = NSMenuItem(title: title, action: nil, keyEquivalent: "")
            h.isEnabled = false
            h.attributedTitle = headerTitle(title)
            return h
        }
        let mi = NSMenuItem(title: title, action: #selector(menuItemClicked(_:)), keyEquivalent: "")
        mi.target = self
        mi.representedObject = it["id"] as? String ?? ""
        mi.isEnabled = kind != "info"
        updateMenuItem(mi, it)
        return mi
    }
    func headerTitle(_ t: String) -> NSAttributedString {
        NSAttributedString(string: t, attributes: [.font: NSFont.systemFont(ofSize: NSFont.smallSystemFontSize, weight: .semibold),
                                                   .foregroundColor: NSColor.secondaryLabelColor])
    }
    func updateMenuItem(_ mi: NSMenuItem, _ it: [String: Any]) {
        let kind = it["kind"] as? String ?? "check"
        if kind == "sep" { return }
        let title = it["title"] as? String ?? ""
        if kind == "header" {
            if mi.attributedTitle != nil { mi.attributedTitle = headerTitle(title) } else if mi.title != title { mi.title = title }
            return
        }
        if mi.title != title { mi.title = title }
        mi.state = (it["checked"] as? Bool ?? false) ? .on : .off
        if let s = it["symbol"] as? String, !s.isEmpty {
            mi.image = NSImage(systemSymbolName: s, accessibilityDescription: nil)
        } else { mi.image = nil }
    }
    func rebuildStatusMenu() {
        let items = menuItemsFromJS
        let shape = items.map(menuShape)
        statusLogin?.state = LoginItem.enabled ? .on : .off
        // the menu may be open: update in place
        if shape == jsMenuShape && jsMenuItems.count == items.count && statusMenu.numberOfItems > 0 {
            for (mi, it) in zip(jsMenuItems, items) { updateMenuItem(mi, it) }
            return
        }
        let m = statusMenu
        m.removeAllItems()
        jsMenuItems = items.map(makeMenuItem)
        jsMenuShape = shape
        jsMenuItems.forEach(m.addItem)
        if !items.isEmpty && (items.last?["kind"] as? String) != "sep" { m.addItem(.separator()) }
        let open = NSMenuItem(title: "Apri \(appName)", action: #selector(openToday), keyEquivalent: "")
        open.target = self; m.addItem(open)
        let cap = NSMenuItem(title: "Cattura…", action: #selector(openCapture), keyEquivalent: "")
        cap.target = self; m.addItem(cap)
        let login = NSMenuItem(title: "Avvio al login", action: #selector(toggleLogin), keyEquivalent: "")
        login.target = self; login.state = LoginItem.enabled ? .on : .off; m.addItem(login)
        statusLogin = login
        let reveal = NSMenuItem(title: "Mostra dati", action: #selector(revealData), keyEquivalent: "")
        reveal.target = self; m.addItem(reveal)
        m.addItem(.separator())
        m.addItem(withTitle: "Esci", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "")
    }
    @objc func menuItemClicked(_ sender: NSMenuItem) {
        guard let id = sender.representedObject as? String, !id.isEmpty else { return }
        if id == "food" || id == "food:add" { showWindow() }
        callJS("window.app && window.app.menuClick && window.app.menuClick(\(jsString(id)))")
    }

    @objc func addFood() {
        showWindow()
        callJS("window.app && window.app.menuClick && window.app.menuClick(\(jsString("food:add")))")
    }
    @objc func toggleLogin() {
        LoginItem.set(!LoginItem.enabled)
        refreshLoginItems()
        web.evaluateJavaScript("window.app && window.app.refreshLogin && window.app.refreshLogin()")
    }
    func refreshLoginItems() {
        DispatchQueue.main.async {
            self.appMenuLogin?.state = LoginItem.enabled ? .on : .off
            self.rebuildStatusMenu()
        }
    }
    @objc func revealData() { NSWorkspace.shared.activateFileViewerSelecting([dataDir]) }
    @objc func reloadPage() { web.reload() }

    func pickVaultFolder(_ done: @escaping (String?) -> Void) {
        let p = NSOpenPanel()
        p.canChooseDirectories = true
        p.canChooseFiles = false
        p.allowsMultipleSelection = false
        p.prompt = "Scegli"
        p.message = "Scegli la cartella del vault Obsidian"
        p.directoryURL = Vault.root.hasPrefix("/") ? URL(fileURLWithPath: Vault.root, isDirectory: true)
            : FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first
        showWindow()
        p.beginSheetModal(for: window) { r in
            if r == .OK, let u = p.url { Vault.root = u.path; done(u.path) } else { done(nil) }
        }
    }

    // <input type="file">
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let p = NSOpenPanel()
        p.allowsMultipleSelection = parameters.allowsMultipleSelection
        p.canChooseDirectories = false
        p.directoryURL = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
        p.beginSheetModal(for: window) { r in completionHandler(r == .OK ? p.urls : nil) }
    }

    // Links open in the browser, <a download> saves a file. Nothing else than the page of the app loads here: this view can talk to the Mac.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if action.shouldPerformDownload { decisionHandler(.download); return }
        if let u = action.request.url, u.scheme == "http" || u.scheme == "https", action.navigationType == .linkActivated {
            NSWorkspace.shared.open(u); decisionHandler(.cancel); return
        }
        let u = action.request.url
        decisionHandler(u?.isFileURL == true && u?.standardizedFileURL.path == page.standardizedFileURL.path ? .allow : .cancel)
    }
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }
    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        decisionHandler(response.canShowMIMEType ? .allow : .download)
    }

    func buildMainMenu() {
        let main = NSMenu()
        let appItem = NSMenuItem(); main.addItem(appItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "Mostra cartella dati", action: #selector(revealData), keyEquivalent: "")
        let login = NSMenuItem(title: "Avvio al login", action: #selector(toggleLogin), keyEquivalent: "")
        login.state = LoginItem.enabled ? .on : .off
        appMenu.addItem(login)
        appMenuLogin = login
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Nascondi \(appName)", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        appMenu.addItem(withTitle: "Esci da \(appName)", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu

        let editItem = NSMenuItem(); main.addItem(editItem)
        let edit = NSMenu(title: "Modifica")
        edit.addItem(withTitle: "Annulla", action: Selector(("undo:")), keyEquivalent: "z")
        edit.addItem(withTitle: "Ripeti", action: Selector(("redo:")), keyEquivalent: "Z")
        edit.addItem(.separator())
        edit.addItem(withTitle: "Taglia", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edit.addItem(withTitle: "Copia", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edit.addItem(withTitle: "Incolla", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edit.addItem(withTitle: "Seleziona tutto", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = edit

        let viewItem = NSMenuItem(); main.addItem(viewItem)
        let view = NSMenu(title: "Vista")
        view.addItem(withTitle: "Oggi", action: #selector(openToday), keyEquivalent: "t")
        view.addItem(withTitle: "Aggiungi cibo…", action: #selector(addFood), keyEquivalent: "n")
        view.addItem(withTitle: "Ricarica pagina", action: #selector(reloadPage), keyEquivalent: "r")
        viewItem.submenu = view

        let winItem = NSMenuItem(); main.addItem(winItem)
        let win = NSMenu(title: "Finestra")
        win.addItem(withTitle: "Riduci", action: #selector(NSWindow.miniaturize(_:)), keyEquivalent: "m")
        win.addItem(withTitle: "Chiudi", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        winItem.submenu = win
        NSApp.mainMenu = main
    }
}

extension AppDelegate: WKDownloadDelegate {
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let p = NSSavePanel()
        p.nameFieldStringValue = suggestedFilename
        p.directoryURL = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
        p.beginSheetModal(for: window) { r in
            // WKDownload does not overwrite: a file the user chose to replace goes first
            if r == .OK, let u = p.url {
                if FileManager.default.fileExists(atPath: u.path) { try? FileManager.default.removeItem(at: u) }
                completionHandler(u)
            } else { completionHandler(nil) }
        }
    }
    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        DispatchQueue.main.async {
            let a = NSAlert()
            a.alertStyle = .warning
            a.messageText = "Esportazione non riuscita"
            a.informativeText = "Il file non è stato scritto: " + error.localizedDescription
            a.addButton(withTitle: "OK")
            if let w = self.window, w.isVisible { a.beginSheetModal(for: w, completionHandler: nil) } else { a.runModal() }
        }
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
