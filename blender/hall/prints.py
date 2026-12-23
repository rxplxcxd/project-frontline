"""
Everything printed or painted in the hall, drawn by code into one picture: the six direction signs, hazard
stripes, bay numbers, load plates, screens, papers. Own designs in the game's own typeface.

`draw(path, fonts)` writes the picture; `AT[name]` is where a print lies in it (x0, y0, x1, y1 as shares,
y up as Blender counts it).
"""
import math
import os

from PIL import Image, ImageDraw, ImageFilter, ImageFont

S = 2048
BOX = {}          # name: x, y, w, h in pixels from the top left
SIGNS = [('play', 'PLAY', 'Operations room', -1), ('operators', 'OPERATORS', 'Ready line', 1), ('weapons', 'WEAPONS', 'Workshop', 1),
         ('shop', 'SHOP', 'Stores', -1), ('profile', 'PROFILE', 'Lockers', -1), ('settings', 'SETTINGS', 'Control room', 1)]
for i, s in enumerate(SIGNS):
    BOX['sign_' + s[0]] = ((i % 2) * 1024, (i // 2) * 312, 1024, 312)
BOX['hazard'] = (0, 940, 512, 96)
BOX['swl'] = (520, 940, 384, 96)
for i in range(12):
    BOX[f'bay{i + 1}'] = (912 + i * 92, 940, 92, 96)
BOX['board'] = (0, 1044, 1024, 512)
BOX['screen_a'] = (1032, 1044, 1008, 568)
BOX['screen_b'] = (0, 1564, 640, 480)
BOX['screen_c'] = (648, 1564, 376, 480)
BOX['paper_a'] = (1032, 1620, 200, 280)
BOX['paper_b'] = (1240, 1620, 200, 280)
BOX['paper_c'] = (1448, 1620, 280, 200)
BOX['photo_a'] = (1736, 1620, 150, 110)
BOX['photo_b'] = (1890, 1620, 150, 110)
BOX['danger'] = (1448, 1828, 280, 150)
BOX['tag'] = (1736, 1740, 304, 80)
BOX['extinguisher'] = (1736, 1828, 150, 150)
BOX['exit'] = (1890, 1828, 150, 75)
BOX['stencil'] = (1032, 1908, 408, 136)
AT = {k: (x / S, 1 - (y + h) / S, (x + w) / S, 1 - y / S) for k, (x, y, w, h) in BOX.items()}

INK, PALE, DIM, ORANGE = (18, 20, 23), (236, 239, 241), (150, 158, 165), (240, 106, 28)


def draw(path, fonts, plan=None):
    im = Image.new('RGB', (S, S), (60, 63, 66))
    d = ImageDraw.Draw(im)
    F = lambda px, w=700: ImageFont.truetype(os.path.join(fonts, f'b{w}.ttf'), px)

    def text(x, y, t, px, col=PALE, w=700, anchor='ls', track=0):
        f = F(px, w)
        if not track:
            d.text((x, y), t, col, f, anchor=anchor)
            return x + d.textlength(t, f)
        for ch in t:
            d.text((x, y), ch, col, f, anchor='ls')
            x += d.textlength(ch, f) + track
        return x

    def slash(x, y, h, w, col=ORANGE):
        k = math.tan(math.radians(14)) * h
        d.polygon([(x + k, y), (x + k + w, y), (x + w, y + h), (x, y + h)], col)

    for name, title, place, way in SIGNS:
        x, y, w, h = BOX['sign_' + name]
        d.rectangle((x, y, x + w - 1, y + h - 1), INK)
        slash(x + 44, y + 58, h - 116, 26)
        text(x + 128, y + 190, title, 158, PALE, 700, track=2)
        text(x + 130, y + 254, place, 52, DIM, 500)
        # an arrow towards the side the place lies on
        cx, cy, r = x + w - 104, y + 236, 40
        d.line([(cx - way * r, cy), (cx + way * r, cy)], PALE, 14)
        d.line([(cx + way * (r - 32), cy - 32), (cx + way * r, cy), (cx + way * (r - 32), cy + 32)], PALE, 14, joint='curve')
        d.ellipse((cx + way * r - 6, cy - 6, cx + way * r + 6, cy + 6), PALE)

    x, y, w, h = BOX['hazard']
    d.rectangle((x, y, x + w - 1, y + h - 1), (20, 21, 23))
    n = 4
    for i in range(-1, n + 1):
        a = x + i * w / n
        d.polygon([(a + h, y), (a + h + w / n / 2, y), (a + w / n / 2, y + h), (a, y + h)], ORANGE)
    d.rectangle((x + w, y, x + w + 7, y + h - 1), (60, 63, 66))

    x, y, w, h = BOX['swl']
    d.rectangle((x, y, x + w - 1, y + h - 1), INK)
    text(x + w / 2, y + 74, 'SWL 20 t', 78, PALE, 700, 'ms')
    for i in range(12):
        x, y, w, h = BOX[f'bay{i + 1}']
        d.rectangle((x, y, x + w - 1, y + h - 1), INK)
        text(x + w / 2, y + 78, f'{i + 1:02d}', 84, PALE, 700, 'ms')

    # a whiteboard after a planning session
    x, y, w, h = BOX['board']
    d.rectangle((x, y, x + w - 1, y + h - 1), (226, 229, 229))
    b, r, k = (36, 62, 120), (168, 44, 34), (44, 47, 50)
    d.line([(x + 60, y + 400), (x + 180, y + 300), (x + 300, y + 330), (x + 470, y + 190), (x + 620, y + 210)], b, 5)
    for q in ((x + 180, y + 300), (x + 470, y + 190)):
        d.ellipse((q[0] - 20, q[1] - 20, q[0] + 20, q[1] + 20), outline=r, width=5)
    d.rectangle((x + 330, y + 90, x + 450, y + 160), outline=k, width=5)
    d.rectangle((x + 500, y + 260, x + 660, y + 350), outline=k, width=5)
    d.line([(x + 330, y + 160), (x + 300, y + 330)], k, 4)
    d.line([(x + 580, y + 350), (x + 560, y + 440), (x + 380, y + 450)], r, 5)
    d.line([(x + 400, y + 436), (x + 380, y + 450), (x + 402, y + 464)], r, 5)
    for i, t in enumerate(('0440  move', '0455  gate 3', '0510  roof', 'radio ch 7', 'bring rope!')):
        text(x + 740, y + 130 + i * 70, t, 50, k if i < 4 else r, 500)
    d.line([(x + 700, y + 60), (x + 700, y + 450)], (170, 174, 176), 3)

    # the big display: a stand-in, the game puts the chosen map there
    x, y, w, h = BOX['screen_a']
    d.rectangle((x, y, x + w - 1, y + h - 1), (9, 15, 20))
    if plan and os.path.exists(plan):
        p = Image.open(plan).convert('RGB').resize((w - 40, int((w - 40) * .42)), Image.LANCZOS)
        p = Image.blend(Image.new('RGB', p.size, (10, 24, 32)), p, .6)
        im.paste(p, (x + 20, y + (h - p.height) // 2))
    for i in range(1, 12):
        d.line([(x + i * w / 12, y + 30), (x + i * w / 12, y + h - 30)], (24, 42, 52), 1)
    text(x + 24, y + 48, 'SECTOR 4', 34, (150, 200, 215), 600)
    text(x + w - 24, y + 48, 'LIVE', 34, ORANGE, 600, 'rs')

    # smaller screens: lists, a curve, a round scan
    x, y, w, h = BOX['screen_b']
    d.rectangle((x, y, x + w - 1, y + h - 1), (8, 13, 17))
    text(x + 24, y + 50, 'HARBOUR WATCH', 34, (150, 200, 215), 600)
    for i in range(9):
        c = (70, 110, 125) if i % 4 else (200, 120, 60)
        d.rectangle((x + 24, y + 84 + i * 40, x + 24 + 90 + (i * 53) % 120, y + 98 + i * 40), c)
        d.rectangle((x + 260, y + 84 + i * 40, x + 260 + 40 + (i * 37) % 70, y + 98 + i * 40), (48, 72, 84))
    pts = [(x + 390 + i * 8, y + 330 - 90 * math.sin(i * .5) * math.exp(-((i - 14) / 9) ** 2) - (i * 7) % 11) for i in range(28)]
    d.line(pts, (120, 190, 205), 3)
    d.rectangle((x + 384, y + 90, x + 616, y + 200), outline=(48, 72, 84), width=2)
    x, y, w, h = BOX['screen_c']
    d.rectangle((x, y, x + w - 1, y + h - 1), (7, 14, 14))
    cx, cy = x + w / 2, y + 220
    for r_ in (50, 100, 150):
        d.ellipse((cx - r_, cy - r_, cx + r_, cy + r_), outline=(38, 88, 80), width=2)
    d.line([(cx, cy), (cx + 120, cy - 90)], (90, 190, 165), 3)
    for q in ((40, -70), (-80, 30), (60, 90)):
        d.ellipse((cx + q[0] - 5, cy + q[1] - 5, cx + q[0] + 5, cy + q[1] + 5), (140, 230, 200))
    text(x + 20, y + h - 40, 'RANGE 12 km', 32, (90, 190, 165), 600)

    for name, lines in (('paper_a', 15), ('paper_b', 9)):
        x, y, w, h = BOX[name]
        d.rectangle((x, y, x + w - 1, y + h - 1), (214, 211, 200))
        text(x + 18, y + 38, 'DUTY LIST' if name == 'paper_a' else 'NOTICE', 26, (40, 42, 45), 700)
        for i in range(lines):
            d.line([(x + 18, y + 62 + i * 14), (x + 18 + 90 + (i * 41) % 74, y + 62 + i * 14)], (110, 110, 106), 3)
        if name == 'paper_b':
            d.rectangle((x + 18, y + 200, x + w - 18, y + 262), outline=(110, 110, 106), width=3)
    x, y, w, h = BOX['paper_c']
    d.rectangle((x, y, x + w - 1, y + h - 1), (206, 208, 202))
    for i in range(7):
        d.line([(x + 14, y + 20 + i * 27), (x + w - 14, y + 20 + i * 27)], (150, 160, 165), 2)
        d.line([(x + 14 + i * 42, y + 20), (x + 14 + i * 42, y + h - 18)], (150, 160, 165), 2)
    d.line([(x + 30, y + 160), (x + 90, y + 110), (x + 150, y + 120), (x + 240, y + 46)], (160, 60, 40), 4)
    for name, c in (('photo_a', (84, 96, 104)), ('photo_b', (112, 96, 80))):
        x, y, w, h = BOX[name]
        d.rectangle((x, y, x + w - 1, y + h - 1), (222, 220, 214))
        d.rectangle((x + 8, y + 8, x + w - 9, y + h - 22), c)
        d.polygon([(x + 8, y + h - 40), (x + 60, y + 44), (x + 96, y + 66), (x + w - 9, y + 38), (x + w - 9, y + h - 22), (x + 8, y + h - 22)], tuple(int(q * .55) for q in c))

    x, y, w, h = BOX['danger']
    d.rectangle((x, y, x + w - 1, y + h - 1), (226, 178, 32))
    d.polygon([(x + 66, y + 24), (x + 116, y + 116), (x + 16, y + 116)], (24, 24, 24))
    d.polygon([(x + 66, y + 48), (x + 98, y + 106), (x + 34, y + 106)], (226, 178, 32))
    d.rectangle((x + 62, y + 66, x + 70, y + 90), (24, 24, 24))
    d.rectangle((x + 62, y + 95, x + 70, y + 102), (24, 24, 24))
    text(x + 130, y + 68, 'CRANE', 46, (24, 24, 24), 700)
    text(x + 130, y + 112, 'overhead', 38, (24, 24, 24), 600)
    x, y, w, h = BOX['tag']
    d.rectangle((x, y, x + w - 1, y + h - 1), (232, 233, 230))
    for i in range(40):
        if (i * 7) % 5 < 3:
            d.rectangle((x + 14 + i * 4, y + 12, x + 14 + i * 4 + 1 + i % 3, y + 58), (24, 24, 24))
    text(x + 190, y + 54, 'PM-0417', 28, (24, 24, 24), 600)
    x, y, w, h = BOX['extinguisher']
    d.rectangle((x, y, x + w - 1, y + h - 1), (178, 28, 24))
    d.rounded_rectangle((x + 58, y + 46, x + 94, y + 126), 10, (240, 240, 238))
    d.rectangle((x + 68, y + 28, x + 84, y + 46), (240, 240, 238))
    d.line([(x + 84, y + 34), (x + 116, y + 44), (x + 118, y + 76)], (240, 240, 238), 6)
    x, y, w, h = BOX['exit']
    d.rectangle((x, y, x + w - 1, y + h - 1), (20, 112, 66))
    text(x + w / 2, y + 54, 'EXIT', 52, (240, 244, 240), 700, 'ms')
    x, y, w, h = BOX['stencil']
    d.rectangle((x, y, x + w - 1, y + h - 1), INK)
    text(x + w / 2, y + 62, 'PORT MERIDIAN', 52, PALE, 700, 'ms')
    text(x + w / 2, y + 112, 'LOGISTICS  HALL 04', 38, ORANGE, 600, 'ms')
    im.save(path, quality=93)
    return path
