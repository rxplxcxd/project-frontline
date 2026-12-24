"""The game's own typeface (Barlow Semi Condensed, OFL) for signs, papers and keys: unpacked from the web fonts once."""
import os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def folder():
    """Where b500.ttf, b600.ttf and b700.ttf are."""
    out = os.environ.get('FONTS') or os.path.join(ROOT, '.asset-cache/fonts')
    for w in (500, 600, 700):
        f = os.path.join(out, f'b{w}.ttf')
        if not os.path.exists(f):
            from fontTools.ttLib import TTFont  # with brotli
            os.makedirs(out, exist_ok=True)
            t = TTFont(os.path.join(ROOT, f'apps/game-client/src/ui/fonts/barlow-semi-condensed-{w}.woff2'))
            t.flavor = None
            t.save(f)
    return out
