"""Rules that find deadlines in the text of a message, in Italian and English.

No network, no files, no clock: the date of the message comes from the caller, in Europe/Rome time.
Entry point: find_deadlines(), at the end. The rules prefer silence to a wrong deadline: events, offers, things other
people will do and messages that look like scams are left out.
"""
import html
import re
import unicodedata
from datetime import date, datetime, timedelta
from html.parser import HTMLParser

MAX_TEXT = 20000      # characters read from a message, after cleaning
MAX_PER_MAIL = 3      # deadlines per message: more than that is a list
AHEAD = 365           # days ahead, at most

# ---------------------------------------------------------------- text


class _Text(HTMLParser):
    BLOCK = {"p", "div", "br", "tr", "li", "h1", "h2", "h3", "h4", "h5", "h6", "table", "ul", "ol", "blockquote", "hr", "section"}
    SKIP = {"script", "style", "head", "title", "noscript", "template"}
    VOID = {"br", "hr", "img", "input", "meta", "link", "col", "area", "base", "wbr", "source"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out, self.stack = [], []

    def _hidden(self, tag, attrs):
        a = {k: (v or "") for k, v in attrs}
        st = re.sub(r"\s+", "", a.get("style", "").lower())
        return tag in self.SKIP or "hidden" in a or bool(re.search(
            r"display:none|visibility:hidden|opacity:0(?![.\d])|font-size:[01](?:px|pt|em)?(?:;|$)|max-height:0", st))

    def handle_starttag(self, tag, attrs):
        if tag in self.BLOCK:
            self.out.append("\n- " if tag == "li" else "\n")
        elif tag in ("td", "th"):
            self.out.append(" ")
        if tag not in self.VOID:
            self.stack.append((tag, self._hidden(tag, attrs)))

    def handle_startendtag(self, tag, attrs):
        if tag in self.BLOCK:
            self.out.append("\n")

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag:
                del self.stack[i:]
                break
        if tag in self.BLOCK:
            self.out.append("\n")

    def handle_data(self, data):
        if not any(h for _, h in self.stack):
            self.out.append(re.sub(r"\s+", " ", data))


def html_text(s):
    p = _Text()
    try:
        p.feed(str(s)[:400000])
        p.close()
    except Exception:  # noqa: BLE001 - broken HTML: what was read so far is kept
        pass
    return "".join(p.out)


def clean(s):
    s = unicodedata.normalize("NFC", str(s or "")).replace("\r\n", "\n").replace("\r", "\n")
    s = re.sub(r"[\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff\u00ad\u034f\ud800-\udfff]", "", s)   # lone surrogates too: json cannot write them
    s = re.sub(r"[\u00a0\u2000-\u200a\u202f\u3000\t]", " ", s)
    s = re.sub(r"(?:https?://|www\.)\S+", "URL", s)               # numbers inside links are not dates
    s = s.replace("\u2019", "'").replace("\u2018", "'").replace("\u2011", "-").replace("\u2010", "-")
    s = re.sub(r"(?m)^\s*[*•·]\s+", "- ", s)                      # bullets
    s = re.sub(r"\*{1,3}|(?<![\w])_{1,2}(?=\w)|(?<=\w)_{1,2}(?![\w])", "", s)   # bold and italics
    return re.sub(r"[ ]{2,}", " ", s)


_ATTR = re.compile(r"^\s*(?:Il (?:giorno )?.{4,120}?ha scritto:|On .{4,120}?wrote:)\s*$", re.I)
_ORIG = re.compile(r"^\s*-{0,}\s*(?:messaggio originale|original message)\s*(?:-{2,}|:)\s*$", re.I)
_FWD = re.compile(r"^\s*(?:-{2,}\s*(?:forwarded message|messaggio inoltrato)\s*-{2,}|(?:inizio messaggio inoltrato|begin forwarded message):?)\s*$", re.I)
_HEAD = re.compile(r"^\s*\*?(da|from|inviato|sent|date|data|a|to|cc|oggetto|subject)\s*:\*?\s*(.*)$", re.I)


# (new text of the message, «Date:» line of the original if it is a forward): quotes, signature and headers go away
def own_text(text, subject=""):
    lines = clean(text)[:MAX_TEXT * 2].split("\n")
    fwd_subj = bool(re.match(r"\s*(?:fwd?|i|inoltro)\s*:", subject or "", re.I))
    out, i, fwd_date = [], 0, None
    while i < len(lines):
        ln = lines[i]
        two = ln + " " + lines[i + 1].strip() if i + 1 < len(lines) else ln
        n = 1 if _ATTR.match(ln) else (2 if _ATTR.match(two) and re.match(r"\s*(?:Il|On)\b", ln) else 0)
        if n:
            j = i + n
            while j < len(lines) and not lines[j].strip():
                j += 1
            if j < len(lines) and lines[j].lstrip().startswith(">"):
                i = j           # quote marked with «>»: only those lines go away
                continue
            break               # quote without marks: the rest is old
        if ln.lstrip().startswith(">"):
            i += 1
            continue
        if ln.rstrip() == "--" or ln == "-- ":
            break               # signature
        if _FWD.match(ln):
            i += 1
            while i < len(lines) and (_HEAD.match(lines[i]) or not lines[i].strip()):
                h = _HEAD.match(lines[i])
                if h and h.group(1).lower() in ("date", "data", "inviato", "sent"):
                    fwd_date = h.group(2)
                i += 1
            continue
        if _ORIG.match(ln) or (re.match(r"^\s*_{8,}\s*$", ln) and i + 1 < len(lines) and _HEAD.match(lines[i + 1])) or (
                _HEAD.match(ln) and re.match(r"\s*\*?(?:da|from)", ln, re.I) and i + 1 < len(lines)
                and re.match(r"\s*\*?(?:inviato|sent|data|date)\s*:", lines[i + 1], re.I)):
            if not fwd_subj:
                break           # reply from Outlook: the old message is below
            i += 0 if _HEAD.match(ln) else 1
            while i < len(lines) and (_HEAD.match(lines[i]) or not lines[i].strip()):
                h = _HEAD.match(lines[i])
                if h and h.group(1).lower() in ("date", "data", "inviato", "sent"):
                    fwd_date = h.group(2)
                i += 1
            continue
        out.append(ln)
        i += 1
    return "\n".join(out)[:MAX_TEXT], fwd_date


# ---------------------------------------------------------------- dates

_M = [("gennaio", "genn", "gen", "january", "jan"), ("febbraio", "febb", "feb", "february"), ("marzo", "mar", "march"),
      ("aprile", "apr", "april"), ("maggio", "mag", "may"), ("giugno", "giu", "june", "jun"), ("luglio", "lug", "july", "jul"),
      ("agosto", "ago", "august", "aug"), ("settembre", "sett", "set", "september", "sept", "sep"),
      ("ottobre", "ott", "october", "oct"), ("novembre", "nov", "november"), ("dicembre", "dic", "december", "dec")]
MONTH = {w: i + 1 for i, ws in enumerate(_M) for w in ws}
_EN_M = "january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec"
_MON = "|".join(sorted(MONTH, key=len, reverse=True))
_W = [("lunedì", "lunedi", "lun", "monday", "mon"), ("martedì", "martedi", "mar", "tuesday", "tues", "tue"),
      ("mercoledì", "mercoledi", "mer", "wednesday", "wed"), ("giovedì", "giovedi", "gio", "thursday", "thurs", "thu"),
      ("venerdì", "venerdi", "ven", "friday", "fri"), ("sabato", "sab", "saturday", "sat"), ("domenica", "dom", "sunday", "sun")]
WDAY = {w: i for i, ws in enumerate(_W) for w in ws}
_WD = "|".join(sorted(WDAY, key=len, reverse=True))
_WDL = "|".join(sorted((w for w in WDAY if len(w) > 4), key=len, reverse=True))   # long names: they also count alone
_NUM = {"un": 1, "una": 1, "uno": 1, "a": 1, "one": 1, "due": 2, "two": 2, "tre": 3, "three": 3, "quattro": 4, "four": 4, "cinque": 5, "five": 5,
        "sei": 6, "six": 6, "sette": 7, "seven": 7, "otto": 8, "eight": 8, "dieci": 10, "ten": 10, "quindici": 15, "fifteen": 15,
        "venti": 20, "twenty": 20, "trenta": 30, "thirty": 30}
_N = r"\d{1,3}|" + "|".join(sorted(_NUM, key=len, reverse=True))
_HOL = {(1, 1), (1, 6), (4, 25), (5, 1), (6, 2), (8, 15), (10, 4), (11, 1), (12, 8), (12, 25), (12, 26)}   # Italian public holidays, Easter Monday is below


def _easter_monday(y):
    a, b, c = y % 19, y // 100, y % 100
    h = (19 * a + b - b // 4 - (b - (b + 8) // 25 + 1) // 3 + 15) % 30
    k = (32 + 2 * (b % 4) + 2 * (c // 4) - h - c % 4) % 7
    month, day = divmod(h + k - 7 * ((a + 11 * h + 22 * k) // 451) + 114, 31)
    return date(y, month, day + 1) + timedelta(days=1)



_ISO = re.compile(r"(?<![\d/.-])(20\d\d)-(\d{1,2})-(\d{1,2})(?![\d/-])")
_NAMED = re.compile(r"(?<![\d/.,])(\d{1,2})(?:st|nd|rd|th|°|º)?\s*(?:di\s+|of\s+)?(" + _MON + r")\b\.?(?:,?\s*(20\d\d)\b|\s*'(\d\d)\b)?", re.I)
_NAMED_US = re.compile(r"\b(" + _EN_M + r")\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?!\s*[:.]\d\d)(?:,?\s*(20\d\d)\b)?", re.I)
_NUMY = re.compile(r"(?<![\d/.,-])(\d{1,2})([/.-])(\d{1,2})\2(20\d\d|\d\d)(?![\d/-])")
_NUMN = re.compile(r"(?<![\d/.,-])(\d{1,2})/(\d{1,2})(?![\d/%])")
_NUMN_PRE = re.compile(r"(?:\b(?:il|al|del|dal|entro|by|on|before|until|till|due|to|e|and|" + _WD + r")\s+|\b(?:l|all|dell|dall)'\s*|[:(–-]\s*|^\W*)$", re.I)
_DAY = re.compile(r"\b(?:entro|scade|scadenza|by|before)\s+(?:e non oltre\s+)?(?:il|the)\s+(?:giorno\s+)?(\d{1,2})(?:st|nd|rd|th)?\b(?!\s*(?:[%€$:/.]\s*\d|%|€|euro|ore\b|giorn|days?\b|" + _MON + r"))", re.I)
_DAY2 = re.compile(r"\b(?:entro|by)\s+(?:e non oltre\s+)?(?:il\s+)?giorno\s+(\d{1,2})\b", re.I)
_CUE_REL = (r"(?:entro(?:\s+e\s+non\s+oltre)?|non\s+oltre|scad(?:e|ono|enza)|fino\s+a|by|before|until|till|no\s+later\s+than|due(?:\s+on)?|"
            r"expir(?:es|e|ing|y)|ends?|clos(?:es|e|ing))")
_REL_WD = re.compile(r"\b" + _CUE_REL + r"\b[:\s]+(?:(?:on|the|la|le|il|di|del|next|this|ore|at|am|pm|prossimo|prossima|\d{1,2}(?:[:.]\d\d)?)\s+){0,5}(" + _WDL + r")\b", re.I)
_WD_N = re.compile(r"\b(" + _WD + r")\.?,?\s+(?:the\s+|il\s+)?(\d{1,2})(?:st|nd|rd|th)?\b(?!\s*(?:[:./]\s*\d|[%€$]|[ap]\.?m\b|(?:" + _MON + r"|ore|euro|giorn\w*|days?|di|of)\b))", re.I)
_REL_NEXT = re.compile(r"\b(?:entro|by|before)\s+(?:(?:la|il|the)\s+)?(?:(?:prossim[ao]|next)\s+(settimana|mese|week|month)|(settimana|mese)\s+prossim[ao])\b", re.I)
_REL_DAY = re.compile(r"\b" + _CUE_REL + r"\s+(?:(?:on|le|di|del|ore|la|alle|the|at|am|pm|\d{1,2}(?:[:.]\d\d)?)\s+){0,5}(oggi|stasera|stanotte|domani|dopodomani|today|tonight|tomorrow|end of (?:the )?day|eod|cob)\b", re.I)
_REL_N = re.compile(r"\b(?:entro|within|in|tra|fra|nei prossimi|the next|within the next|entro i prossimi|hai(?: ancora)?|avete|you have)\s+(?:massimo\s+)?(" + _N + r")\s+(?:(business|working|calendar)\s+)?"
                    r"(giorni|giorno|gg|ore|settimane|settimana|mesi|mese|days?|hours?|weeks?|months?)\b(?:\s+(lavorativi|feriali))?(?:\s+(?:di\s+)?tempo)?", re.I)
_REL_FROM = re.compile(r"\s*(?:lavorativi\s+|di calendario\s+)?(?!(?:da|from) (?:oggi|adesso|today|now|this|questa|quest)|(?:dal|dalla) (?:ricevimento|ricezione|data) (?:di|della) (?:questa|quest|present)|(?:of|from|after) (?:receiving|receipt of) this)(?:da|dal|dalla|dall'|dallo|dagli|dalle|dai|of|from|after|dopo|prima|before)\b", re.I)
_REL_END = re.compile(r"\b(?:entro|by|before|until)\s+(?:(?:la|il|the)\s+)?(?:fine|end\s+of)\s+(?:(?:del|della|dell'|the|this|di|of)\s*)?(mese|settimana|anno|month|week|year|" + _MON + r")\b", re.I)
_REL_MON = re.compile(r"\b(?:entro|by)\s+(?:il\s+mese\s+di\s+)?(" + "|".join(sorted((w for w in MONTH if len(w) > 4 and w != "march"), key=len, reverse=True)) + r")\b(?!\s*\d)", re.I)

_TZ = r"(?:\s*(CET|CEST|EST|EDT|ET|PST|PDT|PT|CST|GMT|UTC|BST))?"
_T_AFTER = re.compile(r"^[\s,(]*(?:-\s*)?(?:(?:al più tardi|e comunque|massimo|non oltre|no later than)\s+)?(?:(?:alle(?:\s+ore)?|ore|h\.?|at|by|before|entro\s+le(?:\s+ore)?)\s*)?(?:(\d{1,2})[:.](\d\d)|(?<=\S\s)(\d{1,2})(?=\s*(?:am|pm|a\.m|p\.m))|(noon|mezzogiorno|mezzanotte|midnight))\s*(am|pm|a\.m\.?|p\.m\.?)?" + _TZ, re.I)
_T_AFTER_H = re.compile(r"^[\s,(]*(?:(?:al più tardi|e comunque|massimo|non oltre|no later than)\s+)?(?:alle(?:\s+ore)?|ore|h\.?|at|entro\s+le(?:\s+ore)?)\s*(\d{1,2})(?![\d/:.]\d)\s*(am|pm)?" + _TZ, re.I)
_T_BEFORE = re.compile(r"(?:\b(?:entro|by|alle|le|ore|at|than|before|until)\s+(?:e\s+non\s+oltre\s+)?(?:le\s+)?(?:ore\s+)?)(\d{1,2})(?:[:.](\d\d))?\s*(am|pm|a\.m\.?|p\.m\.?)?" + _TZ + r"\s*(?:di|del|dell'|dello|of|on|,)?\s*(?:(?:the|il)\s+)?(?:(?:" + _WD + r")\.?,?\s*)?$", re.I)


_T_WORD = re.compile(r"\b(mezzanotte|mezzogiorno|midnight|noon)\s+(?:del(?:l'|lo)?|di|of|on)?\s*(?:(?:" + _WD + r")\.?,?\s*)?$", re.I)

_JOIN = re.compile(r"^[\s,(–-]*(?:(?:dalla|dal) [\w\s]{3,30},?\s*)?(?:(?:ossia|ovvero|cioè|quindi|i\.e\.|that is|e non oltre|entro|by|on|il|the|" + _WD + r")[\s,.]*){0,5}$", re.I)


def is_english(t):
    w = re.findall(r"[a-zà-ù']+", t.lower())
    en = sum(x in ("the", "and", "you", "your", "is", "to", "of", "for", "by", "please", "we", "with", "are", "on", "our") for x in w)
    it = sum(x in ("il", "la", "di", "che", "per", "e", "non", "le", "un", "del", "con", "sono", "entro", "della", "ti", "al", "è", "si", "una") for x in w)
    return en > it


def _mk(y, mo, d):
    try:
        return date(y, mo, d)
    except ValueError:
        return None


# day and month without a year: the year that puts them between 60 days before the message and 10 months after it
def _year(d, mo, sent):
    for y in (sent.year, sent.year + 1, sent.year - 1):
        x = _mk(y, mo, d)
        if x and -60 <= (x - sent).days <= 305:
            return x
    return None


def _last(y, mo):
    return (date(y + (mo == 12), mo % 12 + 1, 1) - timedelta(days=1))


def _workdays(start, n):
    d = start
    while n > 0:
        d += timedelta(days=1)
        if d.weekday() < 5 and (d.month, d.day) not in _HOL and d != _easter_monday(d.year):
            n -= 1
    return d


def _hhmm(h, mi, ap):
    h, mi = int(h), int(mi or 0)
    ap = (ap or "").lower().replace(".", "")
    if ap == "pm" and h < 12:
        h += 12
    if ap == "am" and h == 12:
        h = 0
    return "%02d:%02d" % (h, mi) if h < 24 and mi < 60 else None


_T_IN = re.compile(r"\b(?:le|ore|alle|at|by|before)\s+(\d{1,2})(?:[:.](\d\d))?\s*(am|pm)?\s+(?:di|del|on|of|[a-z]+$)", re.I)


def _time(seg, a, b):
    after, before = seg[b:b + 48], seg[max(0, a - 60):a]
    mi = _T_IN.search(seg[a:b])
    if mi:
        return _hhmm(mi[1], mi[2], mi[3])
    mb = _T_WORD.search(before)
    if mb:
        return "12:00" if mb[1].lower() in ("noon", "mezzogiorno") else "23:59"
    for mt, groups in ((_T_AFTER.match(after), 1), (_T_AFTER_H.match(after), 2), (_T_BEFORE.search(before), 3)):
        if not mt:
            continue
        g = mt.groups()
        if groups == 1:
            if g[3]:
                return "12:00" if g[3].lower() in ("noon", "mezzogiorno") else "23:59"
            h, mi, ap, tz = g[0] or g[2], g[1], g[4], g[5]
        elif groups == 2:
            h, mi, ap, tz = g[0], None, g[1], g[2]
        else:
            h, mi, ap, tz = g
        if tz and tz.upper() not in ("CET", "CEST"):
            return None         # time of another zone: only the day is kept
        return _hhmm(h, mi, ap)
    return None


# [(start, end, date, doubtful, relative)] in the segment, without overlaps; sent = day of the message
def find_dates(seg, sent, english=False):
    hits, used = [], []

    def add(a, b, d, doubt=False, rel=False):
        if d is None or any(a < y and b > x for x, y in used):
            return
        used.append((a, b))
        hits.append((a, b, d, doubt, rel))

    for m in _ISO.finditer(seg):
        add(m.start(), m.end(), _mk(int(m[1]), int(m[2]), int(m[3])))
    for m in _NAMED.finditer(seg):
        d, mo, y = int(m[1]), MONTH[m[2].lower()], m[3] or ("20" + m[4] if m[4] else None)
        add(m.start(), m.end(), _mk(int(y), mo, d) if y else _year(d, mo, sent))
    for m in _NAMED_US.finditer(seg):
        if m[1].lower() == "mar" and not english:
            continue            # in Italian «mar 12» is a Tuesday
        d, mo = int(m[2]), MONTH[m[1].lower()]
        add(m.start(), m.end(), _mk(int(m[3]), mo, d) if m[3] else _year(d, mo, sent))
    for m in _NUMY.finditer(seg):
        a, b, y = int(m[1]), int(m[3]), int(m[4]) + (2000 if len(m[4]) == 2 else 0)
        dm, md = _mk(y, b, a), _mk(y, a, b) if english else None
        both = [x for x in (dm, md) if x and 0 <= (x - sent).days <= AHEAD]
        add(m.start(), m.end(), min(both) if both else dm or md, len(set(both)) > 1)
    for m in _NUMN.finditer(seg):
        a, b = int(m[1]), int(m[2])
        if (a, b) == (24, 7) or not _NUMN_PRE.search(seg[:m.start()]):
            continue
        dm, md = _year(a, b, sent) if b <= 12 else None, _year(b, a, sent) if english and a <= 12 else None
        both = [x for x in (dm, md) if x and x >= sent]
        add(m.start(), m.end(), min(both) if both else dm or md, len(set(both)) > 1)
    for m in _WD_N.finditer(seg):       # «venerdì 8»: the first 8th that is a Friday; if there is none, the first 8th, to be checked
        k, n = WDAY[m[1].lower()], int(m[2])
        days = [d for d in (sent + timedelta(days=i) for i in [*range(93), *range(-1, -15, -1)]) if d.day == n]
        good = [d for d in days if d.weekday() == k]
        if good or (days and re.match(r"\s*(?:$|[,.;:)!?]|(?:alle|ore|at|by|entro)\b)", seg[m.end():])):
            add(m.start(), m.end(), (good or days)[0], not good)
    for m in _REL_NEXT.finditer(seg):
        week = (m[1] or m[2]).lower() in ("settimana", "week")
        add(m.start(), m.end(), sent + timedelta(days=11 - sent.weekday()) if week else _last(sent.year + sent.month // 12, sent.month % 12 + 1), False, True)
    for m in _REL_END.finditer(seg):
        w = m[1].lower()
        if w in ("mese", "month"):
            d = _last(sent.year, sent.month)
        elif w in ("settimana", "week"):
            d = sent + timedelta(days=(4 - sent.weekday()) % 7)
        elif w in ("anno", "year"):
            d = date(sent.year, 12, 31)
        else:
            x = _year(1, MONTH[w], sent.replace(day=1))
            d = _last(x.year, x.month) if x else None
        add(m.start(), m.end(), d, False, True)
    for m in _REL_MON.finditer(seg):
        x = _year(1, MONTH[m[1].lower()], sent.replace(day=1))
        add(m.start(), m.end(), _last(x.year, x.month) if x else None, False, True)
    for rx in (_DAY2, _DAY):
        for m in rx.finditer(seg):
            n = int(m[1])
            if 1 <= n <= 31:
                y, mo = (sent.year, sent.month) if n >= sent.day else (sent.year + sent.month // 12, sent.month % 12 + 1)
                add(m.start(1), m.end(1), _mk(y, mo, n) or _last(y, mo), False, True)
    for m in _REL_DAY.finditer(seg):
        w = m[1].lower()
        add(m.start(), m.end(), sent + timedelta(days={"domani": 1, "tomorrow": 1, "dopodomani": 2}.get(w, 0)), False, True)
    for m in _REL_N.finditer(seg):
        n = int(m[1]) if m[1].isdigit() else _NUM[m[1].lower()]
        u = m[3].lower()
        if _REL_FROM.match(seg[m.end():]):
            continue
        if re.match(r"(?:in|tra|fra|hai|avete|you have)\b", m[0], re.I) and not re.search(r"expir|scad|clos|chiud|ends?\b|tempo", seg, re.I) and not (
                re.match(r"(?:hai|avete|you have)\b", m[0], re.I) and re.match(r"\s*(?:per|to)\b", seg[m.end():], re.I)):
            continue            # «in 5 giorni» needs a deadline word, «hai 5 giorni» is also fine with «per»
        if u.startswith(("ore", "hour")):
            d = sent + timedelta(days=max(1, round(n / 24)))
        elif u.startswith(("sett", "week")):
            d = sent + timedelta(days=7 * n)
        elif u.startswith(("mes", "month")):
            d = sent + timedelta(days=30 * n)
        else:
            d = _workdays(sent, n) if m[4] or (m[2] or "").lower() in ("business", "working") else sent + timedelta(days=n)
        add(m.start(), m.end(), d, False, True)
    for m in _REL_WD.finditer(seg):
        if any(0 <= x - m.end() <= 4 for x, _ in used):
            continue            # «entro venerdì 15 marzo»: the written date wins
        k = (WDAY[m[1].lower()] - sent.weekday()) % 7 or 7
        add(m.start(), m.end(), sent + timedelta(days=k), False, True)
    hits.sort()
    out = []
    for i, h in enumerate(hits):
        nx = hits[i + 1] if i + 1 < len(hits) else None
        if h[4] and nx and not nx[4] and nx[0] - h[1] <= 60 and _JOIN.match(seg[h[1]:nx[0]]):
            hits[i + 1] = nx[:4] + (True,)
            continue
        out.append(hits[i])
    return out


# ---------------------------------------------------------------- words

KINDS = [  # the word closest to the date wins; the order only matters at the same distance
    ("pagamento", r"\bpag(?:a|are|arla|arlo|ata|ato|ati|amento|amenti|abile|hi)\b|\bsald(?:o|are)\b|\bversa(?:re|ta|to|ti|mento|menti)\b|\bboll(?:etta|ette|ettino)\b|\bfattur\w+|\brat[ae]\b|\bcanone\b|\btass[ae]\b|\bcontribut\w+|\bquota\b|\bpagopa\b|\bmav\b|\bf24\b|\btari\b|\beuro a testa\b|\bpay(?:able|ment)?\b|\bpaid\b|\binvoice\b|\bbalance\b|\bfees?\b|\bbill\b|\bimporto\b"),
    ("consegna", r"\bconsegn\w+|\briconsegn\w+|\bcaric(?:a|are|ate|ato|ata|arl[oa]|hi)\b|\bsubmi(?:t|ssion|ssions|tted|tting)\b|\bhand(?:ed)? in\b|\bupload(?:ed)?\b|\b(?:is|are) due\b|\bdue (?:on|by|date|in|at)\b|\belaborat\w+|\btesina\b|\bpresenta(?:re|zione|ta|te|ti)\b|\brelazione\b|\bhomework\b|\bassignment\b|\bmanda(?:re|rmi|temi|mi)?\b|\bmi mand\w+|\bsend (?:me|us|your|the|in)\b"),
    ("candidatura", r"\bcandidat\w+|\bappl(?:y|ication|ications|ying)\b|\bdomand[ae]\b|\bbando\b|\bcall for\b|\bborsa di studio\b|\bscholarship\b|\bfellowship\b"),
    ("iscrizione", r"\biscri(?:zione|zioni|versi|viti|vetevi|vere|tto|tti)\b|\bregistra(?:rsi|ti|zione|zioni|tevi|tion)\b|\bregister\b|\benrol\w*|\bsign up\b|\bimmatricol\w+|\badesion[ei]\b|\baderire\b"),
    ("conferma", r"\bconferm(?:a|are|arci|ate|i|arla|arlo)\b|\brispond\w+|\bfa(?:mmi|teci|cci|temi) sapere\b|\bconfirm\b|\brsvp\b|\breply\b|\blet (?:us|me) know\b|\bcomunica(?:re|teci|ci|rci)\b|\baccettare\b|\baccept (?:the|your|this)\b"),
    ("documenti", r"\bdocument[oi]?\b|\bdocumentazione\b|\bmodul[oi]\b|\bcertificat[oi]\b|\bfirma(?:re|to|ta)?\b|\bsign(?:ed)?\b|\blearning agreement\b|\binvi(?:a|are|arci|armi|arla|arlo|arle|arli|ate|ateci|atemi|ami|aci)\b|\bform\b|\bvisa\b|\bpermit\b"),
    ("prenotazione", r"\bprenota(?:re|ti|zione|zioni|te)\b|\bbook(?:ing)?\b|\bcheck-?in\b"),
    ("ritiro", r"\britir(?:a|are|arlo|arla|alo|ala|o)\b|\bgiacenza\b|\bcollect\b|\bpick(?: it)? up\b"),
    ("restituzione", r"\brestitu\w+|\bprestito\b|\breturn (?:it|the|them)\b|\bloan\b"),
    ("rinnovo", r"\brinnov\w+|\brenew\w*|\bdisd\w+|\bcancel (?:before|by|your)\b|\bfree trial\b|\bpassword\b"),
]
KIND_RE = [(k, re.compile(p, re.I)) for k, p in KINDS]

# words that turn a date into a deadline, before it (in the same segment) or after it
DEAD_NEAR = re.compile(r"\b(?:entro|al più tardi|by|before|until|till|than|due(?: on| by| date)?|deadline|scad(?:e|ono|enza|rà|ranno)|expir\w+|ends?|clos(?:e|es|ing)|chiud(?:e|ono|erà|eranno)|fino al?l?|prima del)\b[\s:]*(?:(?:e non oltre|the|il|l'|le|ore|on|di|del|giorno|alle|at|am|pm|cet|next|this|prossim[oa]|\d{1,2}(?:[:.]\d\d)?|\d{1,2}[:.]\d\d\s*(?:am|pm)|noon|midnight|mezzogiorno|mezzanotte|dell|la|" + _WD + r")[\s,.:']*){0,7}$", re.I)
DEAD_MOVED = re.compile(r"\b(?:scadenza|termine|consegna|deadline|due date)\b.{0,60}\b(?:spostat\w+|prorogat\w+|posticipat\w+|rinviat\w+|extended|moved|postponed)\b.{0,30}\b(?:al|all'|to|until)\s*(?:(?:" + _WD + r")\.?,?\s*)?$|\bsubmissions?(?: date)?:\s*$", re.I)
GONE = re.compile(r"\b(?:deleted|removed|terminated|cancellat\w+|eliminat\w+|disattivat\w+)\s+(?:on|il|dal|after|dopo il)\s+$", re.I)
DEAD_BEFORE = re.compile(r"\bentro\b|\bnon oltre\b|\bal più tardi\b|\bscad(?:e|ono|enza|enze|rà|ranno|ere)\b|\btermine\b|\bdat[ae] limite\b|\bultim[aoie] (?:giorn[oi]|dat[ae])|\bchiud(?:e|ono|erà|eranno)\b|\bchiusura\b|\bprorogat\w+|\btempo fino\b|\bdeadlines?\b|\b(?:is|are) due\b|\bdue(?: (?:on|by|date|in|at)\b|:)|\bno later than\b|\bclos(?:e|es|ing)\b|\blast (?:day|date)\b|\bexpir\w+|\bends\b|\bcut-?off\b|\bopen until\b|\bextended (?:to|until)\b", re.I)
DEAD_AFTER = re.compile(r"^[\s,:–-]*(?:è |is |are )?(?:l'|the |il )?(?:ultimo giorno|termine|scade|scadono|scadenza|deadline|last day|chiudono|closes?)\b", re.I)
WINDOW = re.compile(r"\b(?:iscri\w+|candidat\w+|domand\w+|prenot\w+|registra\w+|pagament\w+|appl\w+|enrol\w*)\b.{0,60}\b(?:apert\w+|possibil\w+|open\w*|dal|from)\b|\b(?:apert\w+|open)\b.{0,60}\b(?:iscri\w+|candidat\w+|registra\w+|appl\w+)", re.I)
REF = re.compile(r"(?:\b(?:del|dal|dall|dell|dated|from|since|a partire dal|opens?|apre|partire|era(?: il| entro il)?|was|sent on|on)|\b(?:pubblicat|emess|ricevut|inviat|effettuat|spedit|issued|shipped|published|si terrà|si svolger\w+)\w*(?: il| l| on)?|\bappello .{0,24}\bil|\b(?:festa|party|cena|pranzo|aperitivo|concerto|lezione|partita|incontro|riunione|meeting|call|volo|laurea|matrimonio|esame|exam)\b[^.;:,]{0,15}\b(?:è|sarà|is|will be)(?: il| on)?|\b(?:event|conference|evento|partenza|departure|check-?(?:in|out)|date):)[\s']*(?:(?:" + _WD + r")\.?,?\s*)?$", re.I)
TIME_DEL = re.compile(r"(?:(?:ore|le|alle)\s+\d{1,2}(?:[:.]\d\d)?|\b(?:mezzanotte|mezzogiorno|midnight|noon)|\d\s*[ap]\.?m\.?)\s+(?:del(?:l'|lo)?|di|of|on)\s*(?:(?:" + _WD + r")\.?,?\s*)?$", re.I)
OVER = re.compile(r"non (?:serve|è|e'|vale|occorre)(?: necessario)? più|\bè passata\b|\bsuperat[ao]\b|\bannullat\w+|\bhas passed\b|\bno longer\b|\bnon (?:è|sono) più\b|\bscadenza .{0,40}\bera\b", re.I)
THEY = re.compile(r"\b(?:ti|vi|la|le|lo) (?:contatter|risponder|invier|ricontatter|aggiorner|comunicher|far)\w+|\bricever(?:ai|à|ete)\b|\b(?:we|our team|they)(?:'ll| will| aim| expect)\b|\byou(?:'ll| will) (?:receive|get|hear)\b|\b(?:sarà|saranno|verrà|verranno) (?:\w+ )?(?:pubblicat|comunicat|addebitat|accreditat|spedit|consegnat|rimborsat|inviat|attivat|restituit)\w+|\b(?:posted|shipped|delivered|refunded|dispatched) within\b|\bconsegna (?:prevista|stimata)\b|\bestimated\b|\barriver(?:à|anno)\b|\bif not received\b|\bnotification of\b|\bwill (?:contact|reply|be (?:charged|published|announced|sent|delivered))\b", re.I)
THEY_NOW = re.compile(r"\b(?:ti|vi|la|le) (?:rispondiamo|contattiamo|ricontattiamo|aggiorniamo|rimborsiamo|facciamo sapere)\b[^.;:,]{0,30}$|\bwe (?:usually |normally |typically )?(?:reply|respond|answer|get back)\b[^.;:,]{0,30}$", re.I)
OPTION = re.compile(r"\bfree cancellation\b|\bcancellazione gratuita\b|\bmodificabil\w+|\brimborsabil\w+|(?<!non-)(?<!non )\brefundable\b|\bvalid[oaie]? (?:fino|solo|until)\b", re.I)
PROMO = re.compile(r"\bscont[oi]\b|\bsaldi\b|\boffert[ae]\b(?! (?:di (?:stage|lavoro|tirocinio|ammissione|posto|scambio)|formativa|didattica)\b)|\bpromo\w*|\bcoupon\b|\bvoucher\b|\b\d{1,2} ?% (?:off|di sconto)|-\d{1,2} ?%|\bdiscount\b|\bspecial offer\b|\bsale\b|\brisparmi\w*|\bblack friday\b|\bsurvey\b|\bsondaggio\b|\bprize draw\b|\bgift card\b|\bin regalo\b|\bgratis\b|\bordina (?:entro|ora|subito)\b|\boffer valid\b|\baffrettati\b|\bwebinar gratuit\w+|\blast chance\b", re.I)
BULK = re.compile(r"\bunsubscribe\b|\bdisiscriv\w+|\bannulla(?:re)? l'iscrizione\b|\?\s*cancellati\b|\b(?:ricevi|riceve) questa (?:newsletter|mail|email)\b|\byou are receiving this\b", re.I)
DONE = re.compile(r"\bnon (?:devi|deve|dovete) fare nulla\b|\bnessuna azione\b|\bnon è (?:richiesta|necessaria) alcuna\b|\bno (?:further )?action (?:is )?(?:needed|required)\b|\b(?:addebitat\w+|rinnover\w+|rinnova) automaticamente\b|\baddebito (?:diretto )?automatico\b|\bautomatically (?:renew\w*|charged)\b|\babbiamo ricevuto il tuo (?:pagamento|modulo)\b|\bpagamento ricevuto\b|\bpayment received\b", re.I)
SCAM = re.compile(r"\b(?:conto|account|mailbox|casella|carta)\b.{0,60}\b(?:sospes\w+|bloccat\w+|chius[ao]\b|suspended|closed|deleted|locked|limitat[oa]\b)|\bconfirm your (?:password|identity|account)\b|\blogin credentials\b|\bverific\w+ (?:i tuoi dati|la tua identità|i suoi dati)\b|\bpremio\b.{0,80}\bdati\b|\b(?:hai vinto|you(?:'ve| have) won|(?:ritira|reclama|riscuoti) (?:ora |subito )?il tuo premio|claim your prize)\b|\bspese doganali\b", re.I)
# a sender whose name has one of these words must write from a domain that contains the value; add your own services
BRANDS = {"poste italiane": "poste", "agenzia delle entrate": "agenziaentrate", "inps": "inps", "paypal": "paypal", "amazon": "amazon", "netflix": "netflix",
          "apple": "apple", "google": "google", "microsoft": "microsoft", "dhl": "dhl"}


# a sender that claims to be a known service and writes from another domain, or the text of a scam
def is_scam(name, addr, text):
    n, dom = clean(name).lower(), str(addr or "").lower().split("@")[-1]
    if any(re.search(r"\b" + re.escape(b) + r"\b", n) and d not in dom for b, d in BRANDS.items()):
        return True
    if re.search(r"\b(?:pacco|spedizione|parcel|package|shipment)\b", text, re.I) and re.search(r"\bpag(?:a|are|amento)\b|\bpay(?:ment)?\b|\bfee\b", text, re.I) and re.search(
            r"\blink\b|\bclicc\w+|\bclick\b", text, re.I):
        return True
    return bool(SCAM.search(text)) and not re.search(r"\bprestito\b", text, re.I)   # «la tessera è sospesa» also comes from a library


# ---------------------------------------------------------------- segments

_ABBR = re.compile(r"\b(?:dott|dr|prof|sig|sigg|art|n|nr|no|es|ecc|ore|h|p|pag|mr|mrs|ms|st|a|m|" + "|".join(w for w in MONTH if len(w) <= 4) + "|" + "|".join(w for w in WDAY if len(w) <= 5) + r")\.$", re.I)
_BUL = re.compile(r"^\s*(?:[-*•·–]|\d{1,2}[.)])\s+")


# [(text, heading above)]: wrapped lines joined, «Label:» joined to its value, then one sentence per segment
def segments(text):
    rows, out, head, bul = [], [], "", False
    for ln in text.split("\n"):
        ln = ln.strip()
        prev = rows[-1] if rows else ""
        if ln and prev and not _BUL.match(ln) and ((len(prev) >= 60 and not re.search(r"[.:;!?]$", prev) and re.match(r"[a-zà-ù0-9(]", ln))
                                                   or (prev.endswith(":") and len(ln) <= 60 and len(prev) <= 60 and not ln.endswith(":"))):
            rows[-1] = prev + " " + ln
        else:
            rows.append(ln)
    for ln in rows:
        if not ln:
            continue
        isb = bool(_BUL.match(ln))
        if not isb and bul:
            head = ""
        bul = isb
        if ln.endswith(":") and not isb:
            out.append((ln, ""))
            head = ln
            continue
        s, a = _BUL.sub("", ln), 0
        for m in re.finditer(r"[.!?;]\s+(?=[A-ZÀ-Ý0-9«\"“(])", s):
            if _ABBR.search(s[a:m.start() + 1]):
                continue
            out.append((s[a:m.start() + 1].strip(), head if isb else ""))
            a = m.end()
        out.append((s[a:].strip(), head if isb else ""))
        if not isb:
            head = ""
    # a real sentence is shorter than 800 characters: the cut keeps the work small on a text built to block the reader
    return [(t.strip(), h) for x, h in out for t in re.findall(r".{1,800}(?:\s|$)|.{800}", x) if t.strip()]


UNTIL = re.compile(r"\b(?:until|till|fino al?l?)\b[^.;]{0,25}$", re.I)
UNTIL_OK = re.compile(r"\bopen\w*|\bapert\w+|\btempo\b|\btime\b|\b(?:have|has|hai|avete|avrai)\b|\bextended\b|\bprorogat\w+|\baccept(?:ed|ing)\b|\bpossibile\b|\bpuoi\b|\bgiacenza\b", re.I)
EVENT = re.compile(r"\btak(?:es?|ing) place\b|\b(?:be|is|are) held\b|\bsi (?:terr|svolg)\w+|\bavrà luogo\b|\bin programma\b|\bcalendario\b|\bcalendar\b|\bschedule\b", re.I)
OLD = re.compile(r"\b(?:original|previous|old|initial|earlier)\s+(?:\w+\s+)?(?:due date|deadline|date)\b[^.;]{0,40}$|\b(?:scadenza|termine|data) (?:originari\w+|precedente|iniziale|del)\b[^.;]{0,30}$", re.I)


def _kind(seg, a, b):
    best = None
    for k, rx in KIND_RE:
        for m in rx.finditer(seg):
            gap = a - m.end() if m.end() <= a else (m.start() - b if m.start() >= b else 0)
            if best is None or gap < best[0]:
                best = (gap, k)
    return best[1] if best else None


# ---------------------------------------------------------------- the question

# find_deadlines(subject, text, sent, sender) -> [{date, time, kind, sure, doubt, seg, near, words}] in order of date.
#   sent: datetime of the message, Europe/Rome; sender: (name, address)
#   sure = the rule is enough, otherwise the model has to agree; doubt = the date should be checked
#   seg, near, words = the sentence, its context and the date as written: only for the model, never saved
def find_deadlines(subject, text, sent, sender=("", "")):
    subject = clean(subject)
    body, fwd = own_text(text, subject)
    base = sent.date()
    if fwd:
        f = find_dates(fwd, base, is_english(fwd))
        if f and 0 <= (base - f[0][2]).days <= 60:
            base = f[0][2]
    whole = subject + "\n" + body
    if is_scam(sender[0], sender[1], whole):
        return []
    eng = is_english(whole)
    bulk = bool(BULK.search(whole)) or bool(re.search(r"\bnewsletter\b", (sender[0] or "") + " " + str(sender[1] or "") + " " + subject, re.I))
    promo = len(PROMO.findall(whole))
    segs = [(re.sub(r"^\s*(?:(?:re|r|fwd?|i|aw)\s*:\s*)+", "", subject, flags=re.I), "")] + segments(body)
    # «non devi fare nulla» without an «if»: nothing to propose in the whole message
    if any(DONE.search(t) and not re.search(r"\b(?:if|se)\b", t, re.I) for t, _ in segs):
        return []
    if bulk and len({h[2] for t, _ in segs for h in find_dates(t, base, eng) if h[2] >= sent.date()}) > 1:
        return []
    skind = _kind(segs[0][0], len(segs[0][0]), len(segs[0][0]))
    found = {}
    for i, (seg, head) in enumerate(segs):
        for a, b, d, doubt, rel in find_dates(seg, base, eng):
            if d < sent.date() or (d - sent.date()).days > AHEAD:
                continue
            pre, post = seg[:a], seg[b:]
            near = rel or bool(DEAD_NEAR.search(pre) or DEAD_MOVED.search(pre) or GONE.search(pre))
            if OVER.search(seg) or THEY.search(seg[:b]) or THEY_NOW.search(pre) or OPTION.search(seg) or OLD.search(pre):
                continue
            if (UNTIL.search(pre) and not UNTIL_OK.search(seg)) or (not near and EVENT.search(seg)):
                continue
            if PROMO.search(seg) or (promo and bulk) or promo >= 3:
                continue
            if not near and REF.search(pre) and not TIME_DEL.search(pre):
                continue
            gov = near or bool(DEAD_BEFORE.search(pre)) or bool(DEAD_AFTER.search(post)) or bool(head and DEAD_BEFORE.search(head)) or bool(
                re.search(r"\b(?:dal|dall'|from)\b.{1,40}(?:\bal|\ball'|\bto|-|–)\s*$", pre, re.I) and WINDOW.search(seg))
            kind = _kind(seg, a, b)
            here = kind is not None or (head and _kind(head, len(head), len(head)) is not None)
            if kind is None:
                kind = (head and _kind(head, len(head), len(head))) or skind
            far = kind is None
            if kind is None:
                for j in (i - 1, i + 1):
                    if 1 <= j < len(segs):
                        kind = kind or _kind(segs[j][0], len(segs[j][0]), len(segs[j][0]))
            label = bool(re.search(r":\s*$", pre)) and here
            if not gov and not label:
                continue
            sure = gov and kind is not None and (near or not far) and not bulk
            near_txt = " ".join(t for t, _ in segs[max(1, i - 1):i + 2]) if i else (segs[1][0] if len(segs) > 1 else "")
            t = _time(seg, a, b)
            if t == "00:00":              # «alle 0:00 del 23» is the night between the 22nd and the 23rd: the last useful day is the 22nd
                d, t = d - timedelta(days=1), "23:59"
                if d < sent.date():
                    continue
            c = dict(date=d.isoformat(), time=t, kind=kind or "altro", sure=sure, doubt=doubt,
                     seg=(head + " " + seg).strip()[:600], near=near_txt[:500], words=seg[a:b][:60])
            k = c["date"]
            if k not in found or (c["sure"], c["time"] is not None) > (found[k]["sure"], found[k]["time"] is not None):
                if k in found and c["time"] is None:
                    c["time"] = found[k]["time"]
                found[k] = c
            elif found[k]["time"] is None:
                found[k]["time"] = c["time"]
    return [found[k] for k in sorted(found)][:MAX_PER_MAIL]
