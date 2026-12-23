"""Copies the Phosphor icons (MIT) into web/icons/ with the names the app uses.

    npm pack @phosphor-icons/core@2.1.1 && tar xf phosphor-icons-core-2.1.1.tgz    # in an empty folder
    python3 tools/phosphor.py <that folder>/package/assets/fill
    node tools/build-icons.js

Not here: the chapters (cap-*) and the laurel trophy, which come from game-icons.net, umore-5, which is the "smiley" of
Phosphor with an open mouth, and progetto, drawn for this app.
"""
import re, sys, pathlib
MAP = {
    'acqua': 'drop', 'area-corpo': 'heartbeat', 'area-disciplina': 'target', 'area-forza': 'barbell', 'area-mente': 'brain',
    'calendario': 'calendar-dots', 'corona': 'crown', 'corsa': 'sneaker-move', 'cronometro': 'timer', 'diario': 'notebook',
    'evitare': 'prohibit', 'lingua': 'translate', 'giornata-piena': 'sun', 'girovita': 'ruler', 'hp': 'heartbeat', 'esami': 'certificate',
    'integratori': 'pill', 'kcal': 'fire', 'lettura': 'book-open', 'livello': 'ranking', 'medaglia': 'medal', 'mobilita': 'person-simple-tai-chi',
    'nutrizione': 'fork-knife', 'palestra': 'barbell', 'pasto-cena': 'bowl-food', 'pasto-colazione': 'coffee', 'pasto-pranzo': 'fork-knife',
    'pasto-spuntini': 'orange', 'peso': 'scales', 'proteine': 'egg', 'da-capo': 'arrow-counter-clockwise', 'schermi': 'device-mobile-slash',
    'scudo': 'shield-check', 'serie': 'flame', 'sonno': 'moon-stars', 'studio': 'graduation-cap', 'trofeo': 'trophy', 'trofeo-diamante': 'diamond',
    'umore': 'smiley', 'vacanza': 'island', 'xp': 'lightning', 'passi': 'footprints', 'copie': 'clock-counter-clockwise',
    # tabs and sections
    'persone': 'users-three', 'persona': 'user', 'obiettivi': 'target', 'scadenze': 'hourglass-medium', 'fare': 'list-checks',
    'umore-1': 'smiley-angry', 'umore-2': 'smiley-sad', 'umore-3': 'smiley-meh', 'umore-4': 'smiley',
    'info': 'info', 'nota': 'note-pencil', 'suono': 'speaker-high', 'muto': 'speaker-slash', 'collega': 'link', 'compleanno': 'cake', 'documento': 'identification-card',
    'viaggio': 'airplane-tilt', 'posta': 'envelope', 'campanella': 'bell', 'aereo': 'paper-plane-tilt',
    'andamento': 'chart-line-up', 'impostazioni': 'gear-six', 'personaggio': 'crown-simple',
    # Schermo tab: apps and devices
    'app-instagram': 'instagram-logo', 'app-youtube': 'youtube-logo', 'app-reddit': 'reddit-logo', 'app-tiktok': 'tiktok-logo',
    'app-facebook': 'facebook-logo', 'app-x': 'x-logo', 'app-linkedin': 'linkedin-logo', 'app-whatsapp': 'whatsapp-logo',
    'app-spotify': 'spotify-logo', 'app-twitch': 'twitch-logo', 'app-chrome': 'google-chrome-logo', 'app-terminale': 'terminal-window',
    'app-mappe': 'map-trifold', 'app-safari': 'compass', 'app-claude': 'sparkle', 'app-messaggi': 'chat-circle', 'app-foto': 'images',
    'app-fotocamera': 'camera', 'app-video': 'television-simple', 'app-musica': 'music-notes', 'app-altro': 'app-window',
    'iphone': 'device-mobile', 'mac': 'laptop', 'troppo': 'warning',
}
src, out = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).resolve().parent.parent / 'web/icons'
for key, name in MAP.items():
    t = (src / (name + '-fill.svg')).read_text().strip()
    assert re.match(r'^<svg [^>]*viewBox="0 0 256 256"', t) and '<script' not in t, name
    (out / (key + '.svg')).write_text(t + '\n')
print(len(MAP), 'icone')
