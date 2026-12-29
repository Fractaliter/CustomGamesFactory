"""Draws the logo (an anvil in front of an ember gear) in every size that the site, the login page, the client and Google need.

  python tools/make_logo.py [folder of the client repo]

Needs Pillow and Chrome (CHROME names another path). Everything comes from the shapes below, so change them here and run it again.
"""
import math
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageFont

ROOT = Path(__file__).resolve().parents[1]
CHROME = os.environ.get("CHROME", r"C:\Program Files\Google\Chrome\Application\chrome.exe")
FONT = ROOT / "apps/web/fonts/BarlowSemiCondensed-Bold.ttf"
BACK = '<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a211b"/><stop offset="1" stop-color="#0c0a09"/></linearGradient>'
EMBER = '<linearGradient id="em" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb14a"/><stop offset=".5" stop-color="#f07830"/><stop offset="1" stop-color="#c9430f"/></linearGradient>'
CREAM = '<linearGradient id="cr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6ecd6"/><stop offset="1" stop-color="#cdbd9f"/></linearGradient>'
ANVIL = "M196 196H418V236C372 240 338 258 330 292C326 318 344 336 372 346V392H164V346C192 336 210 318 206 292C202 268 184 254 160 250C122 244 92 228 72 200Q130 210 196 206Z"


def gear(cx, cy, outer, inner, teeth):
    points = []
    step = 360 / teeth
    for i in range(teeth):
        for radius, part in ((inner, 0), (inner, .17), (outer, .33), (outer, .67), (inner, .83)):
            turn = math.radians(-105 + (i + part) * step)
            points.append(f"{cx + radius * math.cos(turn):.1f} {cy + radius * math.sin(turn):.1f}")
    return "M" + "L".join(points) + "Z"


# The mark fills about 60..452 of a field of 512.
MARK = (f'<path d="{gear(256, 262, 196, 160, 12)}M256 142A120 120 0 1 0 256 382A120 120 0 1 0 256 142Z" fill="url(#em)" fill-rule="evenodd"/>'
        f'<path d="{ANVIL}" fill="url(#cr)" stroke="#120e0b" stroke-width="22" stroke-linejoin="round" paint-order="stroke"/>')


def svg(width, height, body, defs=BACK + EMBER + CREAM):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}"><defs>{defs}</defs>{body}</svg>'


def line(text, x, y, width, fill, gap=0, inside=""):
    """Words exactly as wide as asked. Returns the shape and the height of its capital letters."""
    probe = ImageFont.truetype(str(FONT), 1000)
    size = (width - gap * (len(text) - 1)) / probe.getlength(text) * 1000
    tall = -probe.getbbox("H", anchor="ls")[1] / 1000 * size
    return f'<text x="{x}" y="{y + tall:.1f}" font-family="Logo" font-weight="700" font-size="{size:.1f}" textLength="{width}" fill="{fill}">{inside or text}</text>', tall


def draw(picture, path, width, height, folder):
    page = Path(folder) / "page.html"
    page.write_text(f'<!doctype html><meta charset="utf-8"><style>@font-face{{font-family:Logo;font-weight:700;src:url({FONT.as_uri()})}}body{{margin:0}}svg{{display:block;width:{width}px;height:{height}px}}</style>{picture}', encoding="utf-8")
    path.parent.mkdir(parents=True, exist_ok=True)
    # Chrome does not open a window as small as an icon, so the picture is cut out of a bigger one.
    shot = Path(folder) / "shot.png"
    subprocess.run([CHROME, "--headless=new", "--allow-file-access-from-files", f"--user-data-dir={folder}/chrome", "--hide-scrollbars", "--default-background-color=00000000",
                    "--virtual-time-budget=2000", f"--window-size={max(width, 600)},{max(height, 600)}", f"--screenshot={shot}", page.as_uri()], check=True, capture_output=True)
    Image.open(shot).convert("RGBA").crop((0, 0, width, height)).save(path, optimize=True)
    print(path)


def main():
    client = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    field = '<rect width="512" height="512" fill="url(#bg)"/>'
    tile = svg(512, 512, field.replace("/>", ' rx="96"/>') + MARK)
    square = svg(512, 512, field + MARK)

    # The mark over the name, and the mark beside the name.
    title, tall = line("CUSTOM GAMES", 92, 650, 840, "#e8dcc4", inside='CUSTOM <tspan fill="#f07830">GAMES</tspan>')
    factory, _ = line("FACTORY", 252, 650 + tall + 38, 520, "#e8dcc4", 30)
    stacked = svg(1024, 1024, f'<g transform="translate(188 -40) scale(1.265)">{MARK}</g>{title}{factory}')
    y, words = 0, ""
    for text, fill in (("CUSTOM", "url(#cr)"), ("GAMES", "url(#em)"), ("FACTORY", "url(#cr)")):
        shape, tall = line(text, 600, y, 490, fill)
        words += shape
        y += tall + 26
    wide = svg(1120, 596, f'<g transform="translate(-26 12) scale(1.12)">{MARK}</g><g transform="translate(0 {(596 - y + 26) / 2:.1f})">{words}</g>')

    web, brand, login = ROOT / "apps/web", ROOT / "assets/brand", ROOT / "infra/aws/login"
    for path in (web / "logo.svg", brand / "logo.svg"):
        path.write_text(tile + "\n", encoding="utf-8")
    # Without the field: for the top bar of the site.
    (web / "logo-mark.svg").write_text(svg(512, 512, MARK, EMBER + CREAM).replace('width="512" height="512" viewBox="0 0 512 512"', 'viewBox="52 58 408 408"') + "\n", encoding="utf-8")
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        draw(stacked, web / "logo-name.png", 1024, 1024, folder)
        draw(square, web / "logo-180.png", 180, 180, folder)
        draw(square, brand / "logo-512.png", 512, 512, folder)
        draw(square, brand / "logo-google-120.png", 120, 120, folder)
        draw(wide, login / "logo.png", 560, 298, folder)
        big = Path(folder) / "icon.png"
        draw(tile, big, 512, 512, folder)
        Image.open(big).save(login / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
        if client:
            draw(stacked, client / "Assets/StreamingAssets/Brand/logo.png", 1024, 1024, folder)
            draw(wide, client / "Assets/StreamingAssets/Brand/logo-wide.png", 1120, 596, folder)
            draw(tile, client / "Assets/Brand/icon.png", 1024, 1024, folder)
            # Android cuts its own shape and shows for sure only the middle 61% of the picture.
            draw(svg(512, 512, field), client / "Assets/Brand/icon-back.png", 432, 432, folder)
            draw(svg(512, 512, f'<g transform="translate(256 256) scale(.74) translate(-256 -262)">{MARK}</g>'), client / "Assets/Brand/icon-front.png", 432, 432, folder)


if __name__ == "__main__":
    main()
