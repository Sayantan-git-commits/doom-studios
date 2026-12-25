"""Gets the Studio's open-licence fonts into fonts/ and builds the ones that stand in for Windows fonts.

Fonts that come with Windows (Impact, Arial Black, Georgia, Consolas...) may not be put on a web server, so the Studio
never ships them. style.css and video-editor.css ask the visitor's computer for the real font first and use the open
font below when it is not there. Four of them already have the exact letter widths of the font they replace
(Gelasio = Georgia, Archivo Black = Arial Black, Arimo = Arial, Tinos = Times New Roman). Anton and Inconsolata are resized here to the size of Impact and
Consolas, which their licence (SIL Open Font License 1.1, no reserved names) allows.

    python install_fonts.py          download what is missing, then build the resized fonts
"""
import sys
import urllib.request
from pathlib import Path
from urllib.parse import quote

FONTS = Path(__file__).resolve().parent / 'fonts'
SOURCE = 'https://raw.githubusercontent.com/google/fonts/main/ofl/'
FILES = {
    'montserrat': ['Montserrat[wght].ttf', 'Montserrat-Italic[wght].ttf'],
    'inter': ['Inter[opsz,wght].ttf', 'Inter-Italic[opsz,wght].ttf'],
    'playfairdisplay': ['PlayfairDisplay[wght].ttf', 'PlayfairDisplay-Italic[wght].ttf'],
    'cinzel': ['Cinzel[wght].ttf'],
    'anton': ['Anton-Regular.ttf'], 'archivoblack': ['ArchivoBlack-Regular.ttf'],
    'arimo': ['Arimo[wght].ttf', 'Arimo-Italic[wght].ttf'],
    'tinos': ['Tinos-Regular.ttf', 'Tinos-Bold.ttf', 'Tinos-Italic.ttf', 'Tinos-BoldItalic.ttf'],
    'gelasio': ['Gelasio[wght].ttf', 'Gelasio-Italic[wght].ttf'], 'inconsolata': ['Inconsolata[wdth,wght].ttf'],
}

# Fonts that belong to Windows: the file name there, and the open font and weight to use when it is missing.
WINDOWS = {
    'georgia.ttf': ('Gelasio[wght].ttf', 400), 'georgiab.ttf': ('Gelasio[wght].ttf', 700),
    'georgiai.ttf': ('Gelasio-Italic[wght].ttf', 400), 'georgiaz.ttf': ('Gelasio-Italic[wght].ttf', 700),
    'impact.ttf': ('StudioHeadline.ttf', 400), 'ariblk.ttf': ('ArchivoBlack-Regular.ttf', 400),
    'consola.ttf': ('StudioCode[wght].ttf', 400), 'consolab.ttf': ('StudioCode[wght].ttf', 700),
    'consolai.ttf': ('StudioCode[wght].ttf', 400), 'consolaz.ttf': ('StudioCode[wght].ttf', 700),
    'pala.ttf': ('Gelasio[wght].ttf', 400), 'palab.ttf': ('Gelasio[wght].ttf', 700),
    'palai.ttf': ('Gelasio-Italic[wght].ttf', 400), 'palabi.ttf': ('Gelasio-Italic[wght].ttf', 700),
    'times.ttf': ('Tinos-Regular.ttf', 400), 'timesbd.ttf': ('Tinos-Bold.ttf', 700), 'timesbi.ttf': ('Tinos-BoldItalic.ttf', 700),
    'arial.ttf': ('Arimo[wght].ttf', 400), 'arialbd.ttf': ('Arimo[wght].ttf', 700), 'arialbi.ttf': ('Arimo-Italic[wght].ttf', 700),
    'segoeui.ttf': ('Inter[opsz,wght].ttf', 400), 'seguisb.ttf': ('Inter[opsz,wght].ttf', 600), 'segoeuib.ttf': ('Inter[opsz,wght].ttf', 700),
    'seguibl.ttf': ('Inter[opsz,wght].ttf', 900), 'segoeuiz.ttf': ('Inter-Italic[opsz,wght].ttf', 700),
    'trebuc.ttf': ('Inter[opsz,wght].ttf', 400), 'trebucbd.ttf': ('Inter[opsz,wght].ttf', 700), 'trebucbi.ttf': ('Inter-Italic[opsz,wght].ttf', 700),
    'Inkfree.ttf': ('Caveat-Bold.ttf', 700), 'segoepr.ttf': ('Caveat-Bold.ttf', 700),
    'segoesc.ttf': ('DancingScript-Bold.ttf', 700), 'segoescb.ttf': ('DancingScript-Bold.ttf', 700),
}


def here(name):
    """Where a font is on this computer: its own Windows copy, or the open font that stands in for it."""
    own = Path('C:/Windows/Fonts') / name
    if name not in WINDOWS:
        return FONTS / name
    return own if own.exists() else FONTS / WINDOWS[name][0]


def download():
    for family, names in FILES.items():
        for name in names:
            if (FONTS / name).exists():
                continue
            print('Downloading', name)
            with urllib.request.urlopen(SOURCE + family + '/' + quote(name), timeout=60) as reply:
                (FONTS / name).write_bytes(reply.read())
        licence = FONTS / 'licences' / f'OFL-{family}.txt'
        if not licence.exists():
            licence.parent.mkdir(exist_ok=True)
            with urllib.request.urlopen(SOURCE + family + '/OFL.txt', timeout=60) as reply:
                licence.write_bytes(reply.read())


def widen(font, by):
    """Stretch every letter sideways, with the spaces between pairs of letters."""
    from fontTools.ttLib.tables._g_l_y_f import GlyphCoordinates
    glyf, hmtx = font['glyf'], font['hmtx']
    for name in font.getGlyphOrder():
        glyph = glyf[name]
        if glyph.isComposite():
            for part in glyph.components:
                part.x = round(part.x * by)
        elif glyph.numberOfContours > 0:
            glyph.coordinates = GlyphCoordinates([(round(x * by), y) for x, y in glyph.coordinates])
        advance, side = hmtx[name]
        hmtx[name] = (round(advance * by), round(side * by))
    for name in font.getGlyphOrder():
        glyf[name].recalcBounds(glyf)
    seen = set()

    def walk(item):
        if id(item) in seen or isinstance(item, (str, int, float, type(None))):
            return
        seen.add(id(item))
        if isinstance(item, (list, tuple)):
            for one in item:
                walk(one)
        elif hasattr(item, '__dict__'):
            for key, value in list(vars(item).items()):
                if key in ('XAdvance', 'XPlacement', 'XCoordinate') and isinstance(value, int):
                    setattr(item, key, round(value * by))
                else:
                    walk(value)
    if 'GPOS' in font:
        font['GPOS'].ensureDecompiled(recurse=True)
        walk(font['GPOS'].table)


def narrow(font, letter, by):
    name = font.getBestCmap()[ord(letter)]
    glyph, (advance, side) = font['glyf'][name], font['hmtx'][name]
    if glyph.isComposite():
        glyph.coordinates, glyph.endPtsOfContours, glyph.flags = glyph.getCoordinates(font['glyf'])
        glyph.numberOfContours = len(glyph.endPtsOfContours)
        del glyph.components
    glyph.coordinates.scale((by, 1))
    glyph.coordinates.toInt()
    font['hmtx'][name] = (round(advance * by), round(side * by))


def spaced(font, widths):
    """Give letters the advance they have in another font, half of the change on each side."""
    glyf, hmtx, names, unit = font['glyf'], font['hmtx'], font.getBestCmap(), font['head'].unitsPerEm
    moved = {}
    for code, wide in enumerate(widths, 32):
        name = names.get(code)
        change = round(wide / 1000 * unit) - hmtx[name][0] if name else 0
        if not change or abs(change) > unit * .08 or name in moved or glyf[name].isComposite():
            continue   # a letter that is built very differently keeps its own room
        moved[name] = change // 2
        glyph = glyf[name]
        if glyph.numberOfContours > 0:
            glyph.coordinates.translate((change // 2, 0))
        hmtx[name] = (hmtx[name][0] + change, hmtx[name][1] + change // 2)
    for name in font.getGlyphOrder():
        glyph = glyf[name]
        if glyph.isComposite() and glyph.components[0].glyphName in moved:   # accented letters follow their letter
            base = glyph.components[0].glyphName
            for part in glyph.components[1:]:
                part.x += moved[base]
            hmtx[name] = (hmtx[base][0], hmtx[name][1])
        glyph.recalcBounds(glyf)
        if hasattr(glyph, 'xMin'):
            hmtx[name] = (hmtx[name][0], glyph.xMin)


def resize(font, by):
    """Make every letter larger or smaller without changing the font's own unit."""
    from fontTools.ttLib.scaleUpem import scale_upem
    unit = font['head'].unitsPerEm
    scale_upem(font, round(unit * by))
    font['head'].unitsPerEm = unit


def seated(font, above, below, gap=0):
    """How far the font reaches above and below the line, which decides where a page puts it."""
    unit, table, os2 = font['head'].unitsPerEm, font['hhea'], font['OS/2']
    table.ascent, table.descent, table.lineGap = round(above * unit), -round(below * unit), round(gap * unit)
    os2.sTypoAscender, os2.sTypoDescender, os2.sTypoLineGap = table.ascent, table.descent, table.lineGap
    os2.usWinAscent, os2.usWinDescent = table.ascent, -table.descent


def named(font, family):
    for tag in ('fpgm', 'prep', 'cvt ', 'cvar', 'hdmx', 'LTSH', 'VDMX', 'DSIG', 'STAT'):
        if tag in font:
            del font[tag]
    for name in font['glyf'].keys():
        glyph = font['glyf'][name]
        if hasattr(glyph, 'program') or glyph.isComposite():
            glyph.removeHinting()
    for record in font['name'].names:
        if record.nameID in (1, 4, 16):
            record.string = family
        elif record.nameID in (3, 6, 25):
            record.string = family.replace(' ', '')


def build():
    from fontTools.ttLib import TTFont
    from fontTools.varLib.instancer import instantiateVariableFont
    font = TTFont(FONTS / 'Anton-Regular.ttf')             # Impact is lower and wider than Anton
    resize(font, .905)
    widen(font, 1.149)
    narrow(font, '%', .7)
    spaced(font, IMPACT)
    seated(font, 1.009, .211)
    named(font, 'Studio Headline')
    font.save(FONTS / 'StudioHeadline.ttf')
    font = instantiateVariableFont(TTFont(FONTS / 'Inconsolata[wdth,wght].ttf'), {'wdth': 104.72 * 1.009})
    resize(font, 1.05)                                     # 0.55 of the letter size wide, like Consolas
    seated(font, .743, .257, .171)
    named(font, 'Studio Code')
    font.save(FONTS / 'StudioCode[wght].ttf')
    font = instantiateVariableFont(TTFont(FONTS / 'Gelasio[wght].ttf'), {'wght': 700})
    font.save(FONTS / 'Gelasio-Bold.ttf')                  # the 3D maker cannot pick a weight


# How much room each character from space to ~ takes in Impact, in thousandths of the letter size.
IMPACT = [
    176, 270, 370, 626, 547, 693, 576, 185, 313, 313, 281, 533, 168, 294, 185, 396, 536, 381, 502, 530, 500, 537, 542, 392, 535, 542, 202, 202,
    533, 533, 533, 525, 775, 508, 552, 554, 553, 416, 398, 551, 555, 288, 331, 537, 380, 717, 542, 546, 502, 546, 539, 517, 461, 547, 523, 814,
    482, 473, 397, 282, 396, 282, 483, 552, 333, 504, 520, 495, 520, 511, 289, 519, 524, 274, 280, 478, 274, 771, 523, 511, 519, 518, 358, 471,
    305, 522, 437, 669, 434, 448, 351, 370, 271, 370, 525]

if __name__ == '__main__':
    FONTS.mkdir(exist_ok=True)
    download()
    build()
    print('Fonts are ready in', FONTS, file=sys.stderr)
