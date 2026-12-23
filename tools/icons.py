# /// script
# dependencies = ["fonttools", "skia-pathops"]
# ///
"""Copies the icons of the free sets into web/icons/ with the names the app uses.

    npm i --ignore-scripts --prefix <folder> ionicons@8.1.1 mingcute_icon@2.9.72 @fluentui/svg-icons@1.1.348 @phosphor-icons/core@2.1.1
    uv run tools/icons.py <folder>/node_modules && node tools/build-icons.js

The shapes are the original ones, scaled to a side of 256. The few Ionicons drawn with strokes (ban, link, volume-mute...) become filled shapes,
so that they take the colour like the others, inside the medals too.
Not here: the chapters (cap-*) and the laurel trophy, which come from game-icons.net."""
import pathlib, re, sys
import xml.etree.ElementTree as ET
import pathops
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.svgLib.path import parse_path

IONICONS = {
    # habits, areas, game
    'acqua': 'water', 'area-corpo': 'heart', 'area-disciplina': 'flag', 'area-forza': 'barbell', 'area-mente': 'bulb', 'calendario': 'calendar',
    'cronometro': 'stopwatch', 'diario': 'journal', 'evitare': 'ban', 'giornata-piena': 'sunny', 'hp': 'fitness',
    'esami': 'ribbon', 'kcal': 'flame', 'lettura': 'book', 'lingua': 'chatbubbles', 'livello': 'podium', 'mobilita': 'body', 'nutrizione': 'restaurant',
    'palestra': 'barbell', 'passi': 'footsteps', 'pasto-colazione': 'cafe', 'pasto-pranzo': 'restaurant', 'pasto-spuntini': 'nutrition',
    'peso': 'scale', 'proteine': 'fish', 'da-capo': 'refresh', 'schermi': 'phone-portrait', 'scudo': 'shield', 'serie': 'flame', 'sonno': 'moon',
    'studio': 'school', 'trofeo': 'trophy', 'trofeo-diamante': 'diamond', 'umore': 'happy', 'vacanza': 'umbrella', 'xp': 'flash',
    # tabs and sections
    'aereo': 'paper-plane', 'andamento': 'stats-chart', 'campanella': 'notifications', 'collega': 'link', 'compleanno': 'gift',
    'copie': 'archive', 'dati': 'server', 'documento': 'id-card', 'fare': 'checkmark-circle', 'impostazioni': 'settings', 'info': 'information-circle', 'muto': 'volume-mute',
    'nota': 'create', 'obiettivi': 'flag', 'persona': 'person', 'persone': 'people', 'posta': 'mail', 'progetto': 'folder', 'scadenze': 'hourglass',
    'suono': 'volume-high', 'viaggio': 'airplane',
    # Schermo tab: devices, and apps without a logo of their own
    'iphone': 'phone-portrait', 'mac': 'laptop', 'troppo': 'warning', 'app-foto': 'images', 'app-fotocamera': 'camera', 'app-mappe': 'map',
    'app-messaggi': 'chatbubble', 'app-musica': 'musical-notes', 'app-safari': 'compass', 'app-terminale': 'terminal', 'app-video': 'tv',
}
# what Ionicons does not have, or is hard to read there
MINGCUTE = {'corsa': 'sport/run_fill'}
FLUENT = {'umore-1': 'emoji_angry', 'umore-2': 'emoji_sad', 'umore-3': 'emoji_meh', 'umore-4': 'emoji', 'umore-5': 'emoji_laugh'}
PHOSPHOR = {
    'corona': 'crown', 'girovita': 'ruler', 'integratori': 'pill', 'medaglia': 'medal', 'pasto-cena': 'bowl-food', 'personaggio': 'crown-simple', 'app-altro': 'app-window',
    'app-chrome': 'google-chrome-logo', 'app-claude': 'sparkle', 'app-facebook': 'facebook-logo', 'app-instagram': 'instagram-logo',
    'app-linkedin': 'linkedin-logo', 'app-reddit': 'reddit-logo', 'app-spotify': 'spotify-logo', 'app-tiktok': 'tiktok-logo', 'app-twitch': 'twitch-logo',
    'app-whatsapp': 'whatsapp-logo', 'app-x': 'x-logo', 'app-youtube': 'youtube-logo',
}
SETS = [(IONICONS, 'ionicons/dist/svg/%s.svg'), (MINGCUTE, 'mingcute_icon/svg/%s.svg'), (FLUENT, '@fluentui/svg-icons/icons/%s_24_filled.svg'),
        (PHOSPHOR, '@phosphor-icons/core/assets/fill/%s-fill.svg')]
CAP = {None: pathops.LineCap.BUTT_CAP, 'butt': pathops.LineCap.BUTT_CAP, 'round': pathops.LineCap.ROUND_CAP, 'square': pathops.LineCap.SQUARE_CAP}
JOIN = {None: pathops.LineJoin.MITER_JOIN, 'miter': pathops.LineJoin.MITER_JOIN, 'round': pathops.LineJoin.ROUND_JOIN, 'bevel': pathops.LineJoin.BEVEL_JOIN}


def n(v):
    return ('%.2f' % v).rstrip('0').rstrip('.')


def is_line(e):
    p = pathops.Path()
    parse_path(e.get('d'), p.getPen(glyphSet=None))
    return abs(p.area) < 1


def outline(e):
    """The stroke of an element as a filled shape."""
    d = e.get('d')
    if e.tag == 'circle':
        x, y, r = (float(e.get(k)) for k in ('cx', 'cy', 'r'))
        d = 'M%s %sa%s %s 0 1 0 %s 0a%s %s 0 1 0 %s 0z' % (x - r, y, r, r, 2 * r, r, r, -2 * r)
    p, out = pathops.Path(), SVGPathPen(None, ntos=n)
    parse_path(d, p.getPen(glyphSet=None))
    p.stroke(float(e.get('stroke-width').replace('px', '')), CAP[e.get('stroke-linecap')], JOIN[e.get('stroke-linejoin')], float(e.get('stroke-miterlimit', 4)))
    p.convertConicsToQuads()
    p.simplify(fix_winding=True)
    p.draw(out)
    return '<path d="%s"/>' % out.getCommands()


def shapes(root):
    for e in root.iter():
        e.tag = e.tag.split('}')[-1]
        if e.tag in ('svg', 'g', 'title') or (e.get('d') or '').startswith('M24 0v24H0V0z'):  # the empty box and the signature of MingCute
            continue
        assert e.tag in ('path', 'circle', 'ellipse', 'rect'), e.tag
        if e.get('fill') != 'none' and not (e.get('stroke') and is_line(e)):
            keep = [(k, v) for k, v in e.attrib.items() if not k.startswith('stroke') and k not in ('fill', 'class')]
            yield '<%s %s/>' % (e.tag, ' '.join('%s="%s"' % kv for kv in keep))
        if e.get('stroke'):
            yield outline(e)


src, dst = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).resolve().parent.parent / 'web/icons'
done = {}
for names, where in SETS:
    for key, name in names.items():
        assert key not in done, key
        root = ET.parse(src / (where % name)).getroot()
        side = float((root.get('viewBox') or '0 0 24 24').split()[2])
        body = ''.join(shapes(root))
        if side != 256:
            body = '<g transform="scale(%s)">%s</g>' % (('%.5f' % (256 / side)).rstrip('0'), body)
        done[key] = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor">%s</svg>\n' % body
for key, svg in done.items():
    (dst / (key + '.svg')).write_text(svg)
print(len(done), 'icons')
