"""
Pictures for the gaming hall (casino.py puts them on its models): what the machines show, the cloths of the tables. All drawn here;
names, symbols and layouts are our own.

    glow(path)   1024 x 1024: six reels (3 x 2, 341 x 256 each), six names (3 x 2, 341 x 170), one long jackpot display
    felt(path)   1024 x 1024: roulette cloth above (1024 x 512), card table below (1024 x 512)
    wheel(path)  512 x 512: the ring of pockets
    walls(path)  1024 x 1024: four pictures for the walls (2 x 2)
"""
import math
import random
from PIL import Image, ImageDraw, ImageFilter, ImageFont

FONTS = ["/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"]
REDS = {1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36}
ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26]
NAMES = [("LUCKY HARBOR", "#0e3a6b", "#6fd3ff"), ("CROWN JEWELS", "#4a0d3a", "#ffc65c"), ("DEEP SEVENS", "#063c3a", "#7dffd8"),
         ("NIGHT FERRY", "#1a1550", "#c9b2ff"), ("LIGHTHOUSE", "#5a1a08", "#ffd27a"), ("GOLDEN TIDE", "#3b2a04", "#ffe08a")]


def font(size, serif=True):
    try:
        return ImageFont.truetype(FONTS[0 if serif else 1], size)
    except OSError:
        return ImageFont.load_default(size)


def text(d, xy, s, f, fill, anchor="mm", **k):
    d.text(xy, s, font=f, fill=fill, anchor=anchor, **k)


def star(cx, cy, r, n=5, inner=0.45, turn=-math.pi / 2):
    return [(cx + math.cos(turn + i * math.pi / n) * r * (1 if i % 2 == 0 else inner), cy + math.sin(turn + i * math.pi / n) * r * (1 if i % 2 == 0 else inner)) for i in range(2 * n)]


def symbol(d, k, x, y, r):
    if k == 0:
        text(d, (x + 2, y + 3), "7", font(int(r * 2.3)), "#5a0808")
        text(d, (x, y), "7", font(int(r * 2.3)), "#ff3b30", stroke_width=2, stroke_fill="#ffe9a0")
    elif k == 1:  # crown
        p = [(-1, .7), (-1, -.35), (-.5, .1), (0, -.8), (.5, .1), (1, -.35), (1, .7)]
        d.polygon([(x + a * r, y + b * r) for a, b in p], fill="#f6b93b", outline="#7a4b05", width=3)
        for a in (-.55, 0, .55): d.ellipse((x + a * r - 5, y + .35 * r - 5, x + a * r + 5, y + .35 * r + 5), fill="#e8304a")
    elif k == 2:  # anchor
        w = max(4, int(r * .2))
        d.ellipse((x - .22 * r, y - .95 * r, x + .22 * r, y - .5 * r), outline="#cfe8ff", width=w // 2 + 1)
        d.line((x, y - .5 * r, x, y + .85 * r), fill="#cfe8ff", width=w)
        d.line((x - .5 * r, y - .25 * r, x + .5 * r, y - .25 * r), fill="#cfe8ff", width=w)
        d.arc((x - .8 * r, y - .55 * r, x + .8 * r, y + .9 * r), 15, 165, fill="#cfe8ff", width=w)
    elif k == 3:  # bell
        d.pieslice((x - .7 * r, y - .8 * r, x + .7 * r, y + .7 * r), 180, 360, fill="#ffd24a")
        d.polygon([(x - .7 * r, y - .05 * r), (x + .7 * r, y - .05 * r), (x + .95 * r, y + .6 * r), (x - .95 * r, y + .6 * r)], fill="#ffd24a")
        d.ellipse((x - .2 * r, y + .5 * r, x + .2 * r, y + .9 * r), fill="#b8791a")
    elif k == 4:  # gem
        p = [(-.9, -.25), (-.5, -.75), (.5, -.75), (.9, -.25), (0, .9)]
        d.polygon([(x + a * r, y + b * r) for a, b in p], fill="#35c8ff", outline="#eaffff", width=2)
        for a in (-.45, .45): d.line((x + a * r, y - .25 * r, x, y + .9 * r), fill="#eaffff", width=2)
        d.line((x - .9 * r, y - .25 * r, x + .9 * r, y - .25 * r), fill="#eaffff", width=2)
    elif k == 5:  # cherries
        for a in (-.45, .42): d.line((x + a * r, y + .3 * r, x + .1 * r, y - .8 * r), fill="#4fae3a", width=4)
        for a in (-.45, .42): d.ellipse((x + (a - .42) * r, y - .05 * r, x + (a + .42) * r, y + .8 * r), fill="#e0213a", outline="#ffb0b0", width=2)
    else:
        d.polygon(star(x, y, r), fill="#ffe45c", outline="#b06a00", width=2)


def bloom(im, r=9, k=0.22):
    from PIL import ImageChops
    return ImageChops.add(im, im.filter(ImageFilter.GaussianBlur(r)).point(lambda v: int(v * k)))


def glow(path):
    im, R = Image.new("RGB", (1024, 1024), "#000"), random.Random(7)
    for i, (name, back, fore) in enumerate(NAMES):
        x0, y0, w, h = (i % 3) * 341, (i // 3) * 256, 341, 256
        t = Image.new("RGB", (w, h), back)
        d = ImageDraw.Draw(t)
        for k in range(24):
            a = k * math.pi / 12
            if k % 2: d.polygon([(w / 2, h / 2), (w / 2 + 400 * math.cos(a), h / 2 + 400 * math.sin(a)), (w / 2 + 400 * math.cos(a + .26), h / 2 + 400 * math.sin(a + .26))], fill=tuple(min(255, int(v * 1.5) + 8) for v in Image.new("RGB", (1, 1), back).getpixel((0, 0))))
        for c in range(3):
            cx = 20 + c * 102
            d.rounded_rectangle((cx, 34, cx + 96, 210), 6, fill="#cfc6ae")
            for r in range(3): symbol(d, R.randrange(7) if not (r == 1 and i in (1, 4)) else i % 7, cx + 48, 63 + r * 59, 23)
        d.line((10, 122, 331, 122), fill="#ff4030", width=3)
        d.rectangle((0, 0, w, 27), fill="#000")
        text(d, (w / 2, 14), name, font(18), fore)
        for k, (l, v) in enumerate((("CREDIT", R.randrange(20, 9000)), ("BET", R.choice((5, 10, 25, 50))), ("WIN", R.choice((0, 0, 40, 125))))):
            text(d, (56 + k * 114, 224), l, font(10, False), "#bbb")
            text(d, (56 + k * 114, 241), f"{v:,}", font(17, False), "#ffcf4a")
        im.paste(t, (x0, y0))
        # the name over it
        y1 = 512 + (i // 3) * 170
        t = Image.new("RGB", (341, 170), back)
        d = ImageDraw.Draw(t)
        for k in range(9): d.ellipse((170 - 40 * k, 85 - 22 * k, 170 + 40 * k, 85 + 22 * k), outline=fore if k % 3 == 0 else back, width=2)
        for k, w2 in enumerate(name.split() if " " in name else [name]):
            two = " " in name
            text(d, (172, (58 + k * 56 if two else 85) + 3), w2, font(46 if len(w2) < 8 else 40), "#000")
            text(d, (170, 58 + k * 56 if two else 85), w2, font(46 if len(w2) < 8 else 40), fore, stroke_width=1, stroke_fill="#fff")
        for k in range(17):
            for yy in (6, 163): d.ellipse((6 + k * 20.3 - 4, yy - 4, 6 + k * 20.3 + 4, yy + 4), fill="#fff3c8" if k % 2 else "#ff9d2e")
        im.paste(t, (x0, y1))
    t = Image.new("RGB", (1024, 172), "#1a0406")
    d = ImageDraw.Draw(t)
    d.rectangle((8, 8, 1015, 163), outline="#ffb347", width=4)
    text(d, (250, 86), "JACKPOT", font(76), "#ffcf5a", stroke_width=2, stroke_fill="#a0400a")
    text(d, (730, 86), "1,284,650", font(88, False), "#ff5a3c")
    im.paste(t, (0, 852))
    bloom(im).save(path, quality=92)


def cloth(w, h, base, seed):
    im = Image.new("RGB", (w, h), base)
    n = Image.effect_noise((w, h), 26).convert("L")
    return Image.blend(im, Image.merge("RGB", [n.point(lambda v, c=c: max(0, min(255, int(c + (v - 128) * 0.25)))) for c in im.getpixel((0, 0))]), 0.75)


def felt(path):
    im = Image.new("RGB", (1024, 1024))
    t = cloth(1024, 512, "#0f4a34", 1)
    d, line = ImageDraw.Draw(t), "#d9cfa6"
    # the numbers: twelve columns of three; nought at the end by the wheel
    x0, y0, cw, ch = 400, 60, 46, 84
    d.polygon([(x0, y0), (x0, y0 + 3 * ch), (x0 - 34, y0 + 3 * ch - 40), (x0 - 34, y0 + 40)], outline=line, fill="#1b7a48")
    text(d, (x0 - 14, y0 + 1.5 * ch), "0", font(30), "#fff")
    for n in range(1, 37):
        c, r = (n - 1) // 3, 2 - (n - 1) % 3
        b = (x0 + c * cw, y0 + r * ch, x0 + (c + 1) * cw, y0 + (r + 1) * ch)
        d.rectangle(b, outline=line, width=2)
        cx, cy = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
        d.ellipse((cx - 19, cy - 26, cx + 19, cy + 26), fill="#a5182a" if n in REDS else "#15161a")
        q = Image.new("L", (40, 40), 0)
        text(ImageDraw.Draw(q), (20, 20), str(n), font(22), 255)
        q = q.rotate(90)
        t.paste("#fff", (int(cx - 20), int(cy - 20)), q)
    for k, s in enumerate(("1st 12", "2nd 12", "3rd 12")):
        b = (x0 + k * 4 * cw, y0 + 3 * ch, x0 + (k + 1) * 4 * cw, y0 + 3 * ch + 56)
        d.rectangle(b, outline=line, width=2)
        text(d, ((b[0] + b[2]) / 2, (b[1] + b[3]) / 2), s, font(26), line)
    for k, s in enumerate(("1-18", "EVEN", "RED", "BLACK", "ODD", "19-36")):
        b = (x0 + k * 2 * cw, y0 + 3 * ch + 56, x0 + (k + 1) * 2 * cw, y0 + 3 * ch + 112)
        d.rectangle(b, outline=line, width=2)
        cx, cy = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
        if s in ("RED", "BLACK"): d.polygon([(cx - 34, cy), (cx, cy - 20), (cx + 34, cy), (cx, cy + 20)], fill="#a5182a" if s == "RED" else "#15161a")
        else: text(d, (cx, cy), s, font(20), line)
    text(d, (180, 470), "MERIDIAN CROWN", font(24), line)
    im.paste(t, (0, 0))
    t = cloth(1024, 512, "#5b0f1e", 2)
    d = ImageDraw.Draw(t)
    # dealer at the straight side (top); arcs of text, seven places
    def arc(s, f, r, cx, cy, fill, spread):
        for i, c in enumerate(s):
            a = math.pi / 2 + spread * (0.5 - (i + .5) / len(s))
            g = Image.new("L", (60, 60), 0)
            text(ImageDraw.Draw(g), (30, 30), c, f, 255)
            g = g.rotate(-math.degrees(a - math.pi / 2), resample=Image.BICUBIC)
            t.paste(fill, (int(cx + r * math.cos(a) - 30), int(cy + r * 0.62 * math.sin(a) - 30)), g)
    arc("BLACKJACK PAYS 3 TO 2", font(38), 380, 512, 0, "#e7c56a", 1.45)
    arc("DEALER STANDS ON 17 AND DRAWS TO 16", font(22, False), 290, 512, 0, "#e9dcc0", 1.5)
    for i in range(7):
        a = math.pi * (0.1 + 0.8 * i / 6)
        cx, cy = 512 + 455 * math.cos(a), 0 + 445 * math.sin(a) * 0.92
        d.rounded_rectangle((cx - 30, cy - 40, cx + 30, cy + 40), 8, outline="#e7c56a", width=3)
        d.polygon(star(cx, cy, 13), fill="#e7c56a")
    symbol(d, 1, 512, 130, 34)
    im.paste(t, (0, 512))
    im.save(path, quality=92)


def wheel(path):
    im = Image.new("RGB", (512, 512), "#2b1409")
    d = ImageDraw.Draw(im)
    n = len(ORDER)
    for i, v in enumerate(ORDER):
        a0, a1 = 360 * i / n - 90, 360 * (i + 1) / n - 90
        d.pieslice((6, 6, 506, 506), a0, a1, fill="#1b7a48" if v == 0 else "#a5182a" if v in REDS else "#121317", outline="#d9b56a", width=2)
        g = Image.new("L", (44, 44), 0)
        text(ImageDraw.Draw(g), (22, 22), str(v), font(20), 255)
        m = math.radians((a0 + a1) / 2)
        g = g.rotate(-math.degrees(m) - 90, resample=Image.BICUBIC)
        im.paste("#fff", (int(256 + 226 * math.cos(m) - 22), int(256 + 226 * math.sin(m) - 22)), g)
    d.ellipse((66, 66, 446, 446), fill="#1a0c06", outline="#d9b56a", width=3)
    for i in range(n):
        a = math.radians(360 * i / n - 90)
        d.line((256 + 150 * math.cos(a), 256 + 150 * math.sin(a), 256 + 188 * math.cos(a), 256 + 188 * math.sin(a)), fill="#b98f45", width=3)
    for k in range(150, 0, -2):
        c = 0.55 + 0.45 * math.sin(k / 24)
        d.ellipse((256 - k, 256 - k, 256 + k, 256 + k), fill=(int(110 * c), int(58 * c), int(26 * c)))
    im.save(path, quality=92)


if __name__ == "__main__":
    import sys
    glow(sys.argv[1] + "/glow.jpg"); felt(sys.argv[1] + "/felt.jpg"); wheel(sys.argv[1] + "/wheel.jpg")


def _grain(im, seed, k=9):
    """Brush and canvas: a little uneven, so that it does not look printed."""
    rnd = random.Random(seed)
    n = Image.new("L", (im.width // 3, im.height // 3))
    n.putdata([128 + int(rnd.gauss(0, k)) for _ in range(n.width * n.height)])
    n = n.resize(im.size, Image.BICUBIC)
    return Image.composite(Image.eval(im, lambda v: min(255, int(v * 1.09))), Image.eval(im, lambda v: int(v * 0.93)), n.point(lambda v: 255 if v > 128 else 0).filter(ImageFilter.GaussianBlur(1.2)))


def _fan(d, cx, cy, r, a0, a1, n, cols):
    for i in range(n):
        p, q = a0 + (a1 - a0) * i / n, a0 + (a1 - a0) * (i + 1) / n
        d.pieslice((cx - r, cy - r, cx + r, cy + r), p, q, fill=cols[i % len(cols)])


def walls(path):
    S, out = 1024, Image.new("RGB", (1024, 1024))
    ims = []
    # the lighthouse, its beam over the swell
    im = Image.new("RGB", (S, S), "#10243a"); d = ImageDraw.Draw(im)
    _fan(d, 640, 330, 1300, 100, 260, 16, ["#17324d", "#21476a"])
    d.polygon([(640, 330), (-40, 90), (-40, 420)], fill="#e9c877"); d.polygon([(640, 330), (-40, 180), (-40, 330)], fill="#f6e3ae")
    for i, c in enumerate(["#1c4f66", "#17425a", "#12354c", "#0d283c"]):
        y = 640 + i * 95
        for k in range(-1, 7):
            d.ellipse((k * 190 - 60 * (i % 2), y, k * 190 + 230 - 60 * (i % 2), y + 260), fill=c, outline="#cfa75a", width=5)
    d.polygon([(560, 860), (600, 380), (680, 380), (720, 860)], fill="#efe6d2")
    for k in range(3): d.polygon([(585 - 8 * k * 1.2, 470 + k * 140), (695 + 8 * k * 1.2, 470 + k * 140), (700 + 8 * k * 1.2, 530 + k * 140), (580 - 8 * k * 1.2, 530 + k * 140)], fill="#8d2130")
    d.rectangle((590, 290, 690, 380), fill="#f7d98b", outline="#2a1a12", width=8); d.polygon([(575, 290), (640, 225), (705, 290)], fill="#2a1a12")
    d.polygon([(420, 900), (500, 800), (790, 800), (900, 900)], fill="#1b1d22"); ims.append(im)
    # the crown before a rising sun
    im = Image.new("RGB", (S, S), "#3b0c16"); d = ImageDraw.Draw(im)
    _fan(d, 512, 760, 1100, 180, 360, 26, ["#5b1322", "#a8742c"])
    d.ellipse((232, 480, 792, 1040), fill="#e0b257"); d.rectangle((0, 760, S, S), fill="#1c0a10")
    d.polygon([(282, 760), (242, 470), (392, 600), (512, 380), (632, 600), (782, 470), (742, 760)], fill="#f3dfae", outline="#5b1322", width=10)
    for x, y in ((242, 455), (512, 365), (782, 455)): d.ellipse((x - 32, y - 32, x + 32, y + 32), fill="#8d2130", outline="#f3dfae", width=8)
    d.rectangle((282, 690, 742, 735), fill="#8d2130")
    for k in range(7): d.line((120 + k * 26, 800 + k * 30, 904 - k * 26, 800 + k * 30), fill="#a8742c", width=6)
    ims.append(im)
    # a whale under the moon
    im = Image.new("RGB", (S, S), "#0c2b33"); d = ImageDraw.Draw(im)
    d.ellipse((560, 90, 860, 390), fill="#f0e2bd")
    for k in range(5): d.arc((420 - k * 60, -50 - k * 60, 1000 + k * 60, 530 + k * 60), 0, 360, fill="#1e5560", width=7)
    d.polygon([(0, 600), (S, 600), (S, S), (0, S)], fill="#0a1f28")
    d.pieslice((120, 380, 780, 940), 180, 360, fill="#24343c"); d.polygon([(130, 660), (780, 660), (930, 560), (985, 450), (900, 480), (845, 420), (850, 540), (760, 600)], fill="#24343c")
    for k in range(9): d.arc((150 + k * 14, 480 + k * 16, 560 - k * 10, 860 + k * 6), 95, 178, fill="#c7b48a", width=4)
    d.ellipse((250, 590, 274, 614), fill="#f0e2bd")
    for i in range(4):
        for k in range(-1, 8): d.arc((k * 160 + i * 40, 650 + i * 85, k * 160 + 170 + i * 40, 800 + i * 85), 180, 360, fill="#c79a4e" if i % 2 else "#2f6d78", width=8)
    ims.append(im)
    # a dancer out of a few cuts
    im = Image.new("RGB", (S, S), "#e6d6b4"); d = ImageDraw.Draw(im)
    _fan(d, 330, 1010, 980, 250, 350, 9, ["#d1b98a", "#c44a35", "#e6d6b4", "#1f3b4a"])
    d.ellipse((90, 90, 470, 470), fill="#c44a35")
    d.polygon([(470, 330), (560, 330), (620, 620), (900, 960), (250, 960), (450, 620)], fill="#181a20")
    d.polygon([(620, 620), (900, 960), (700, 960)], fill="#a8742c"); d.polygon([(450, 620), (250, 960), (420, 960)], fill="#1f3b4a")
    d.ellipse((470, 205, 562, 320), fill="#181a20"); d.polygon([(552, 350), (760, 180), (775, 200), (575, 420)], fill="#181a20"); d.polygon([(478, 350), (300, 430), (300, 455), (470, 410)], fill="#181a20")
    d.arc((730, 60, 930, 260), 0, 360, fill="#a8742c", width=12); ims.append(im)
    for i, q in enumerate(ims):
        out.paste(_grain(q.resize((512, 512), Image.LANCZOS), i), ((i % 2) * 512, (i // 2) * 512))
    out.save(path, quality=90)
