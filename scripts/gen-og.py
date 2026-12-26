#!/usr/bin/env python3
"""Pre-renders the Open Graph preview cards (1200x630 PNG) per page and language.

Output: public/assets/og/<page>-<lang>.png
Needs: Pillow, fonts Inter Display / DejaVu Sans Mono, node (to read the route count).
Run:   python3 scripts/gen-og.py
"""
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public' / 'assets' / 'og'
S = 2
W, H = 1200 * S, 630 * S

BG, PANEL, LINE = (12, 12, 13), (20, 20, 22), (38, 38, 42)
ORANGE, LIME, CREAM = (255, 61, 18), (212, 255, 63), (241, 238, 228)

FONT_DISPLAY = '/usr/share/fonts/opentype/inter/InterDisplay-Black.otf'
FONT_TEXT = '/usr/share/fonts/opentype/inter/Inter-Medium.otf'
FONT_MONO = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'
FONT_MONO_B = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf'


def font(path, size):
    return ImageFont.truetype(path, size * S)


def mix(color, alpha):
    return tuple(round(BG[i] + (color[i] - BG[i]) * alpha) for i in range(3))


def route_count():
    out = subprocess.run(
        ['node', '-e', "import('./src/routes-registry.js').then(m=>console.log(m.routes.length))"],
        cwd=ROOT, capture_output=True, text=True, check=True)
    return int(out.stdout.strip())


def tracked(draw, xy, text, fnt, fill, tracking):
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=fnt, fill=fill)
        x += fnt.getlength(ch) + tracking * S
    return x


def tracked_width(text, fnt, tracking):
    return sum(fnt.getlength(c) + tracking * S for c in text) - tracking * S


def logo(draw, x, y, size):
    k = size / 290
    draw.rounded_rectangle((x, y, x + size, y + size), radius=16 * k, fill=(17, 17, 19))
    draw.rectangle((x, y, x + 52 * k, y + size), fill=ORANGE)
    draw.rounded_rectangle((x, y, x + size, y + size), radius=16 * k, outline=LINE, width=2)
    draw.polygon([(x + 103 * k, y + 66 * k), (x + 218 * k, y + 145 * k), (x + 103 * k, y + 224 * k)], fill=LIME)
    draw.rectangle((x + 103 * k, y + 246 * k, x + 223 * k, y + 259 * k), fill=CREAM)


def chip(draw, x, y, text, fnt, color, pad_x=22, pad_y=12, tracking=0, filled=False):
    tw = tracked_width(text, fnt, tracking) if tracking else fnt.getlength(text)
    th = fnt.size
    w, h = tw + pad_x * 2 * S, th + pad_y * 2 * S
    box = (x, y, x + w, y + h)
    if filled:
        draw.rounded_rectangle(box, radius=h / 2, fill=color)
        text_fill = BG
    else:
        draw.rounded_rectangle(box, radius=h / 2, outline=color, width=2 * S)
        text_fill = color
    ty = y + pad_y * S - th * 0.12
    if tracking:
        tracked(draw, (x + pad_x * S, ty), text, fnt, text_fill, tracking)
    else:
        draw.text((x + pad_x * S, ty), text, font=fnt, fill=text_fill)
    return x + w


def base(badge):
    img = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(img)
    for gx in range(0, W, 60 * S):
        d.line((gx, 0, gx, H), fill=(16, 16, 18), width=1)
    for gy in range(0, H, 60 * S):
        d.line((0, gy, W, gy), fill=(16, 16, 18), width=1)
    d.rectangle((0, 0, 56 * S, H), fill=ORANGE)
    logo(d, 112 * S, 44 * S, 64 * S)
    d.text((196 * S, 52 * S), 'simple-ytapi', font=font(FONT_MONO_B, 30), fill=CREAM)
    bf = font(FONT_MONO_B, 21)
    bw = tracked_width(badge, bf, 4) + 44 * S
    chip(d, 1128 * S - bw, 50 * S, badge, bf, LIME, tracking=4)
    return img, d


def headline(d, lines, y, size):
    f = font(FONT_DISPLAY, size)
    for i, line in enumerate(lines):
        yy = (y + i * size * 0.98) * S
        if line.endswith('.'):
            d.text((112 * S, yy), line[:-1], font=f, fill=CREAM)
            d.text((112 * S + f.getlength(line[:-1]), yy), '.', font=f, fill=ORANGE)
        else:
            d.text((112 * S, yy), line, font=f, fill=CREAM)


def equalizer(d, x, base_y, heights, bar=22, gap=12):
    for i, h in enumerate(heights):
        bx = x + i * (bar + gap) * S
        d.rectangle((bx, base_y - h * S, bx + bar * S, base_y), fill=LIME if i % 3 else ORANGE)


def terminal(d, y, rows, title_left, title_right):
    x0, x1, y1 = 112 * S, 1128 * S, y + 218 * S
    d.rounded_rectangle((x0, y, x1, y1), radius=18 * S, fill=PANEL, outline=LINE, width=2)
    d.rectangle((x0 + 2, y + 52 * S, x1 - 2, y + 54 * S), fill=LINE)
    for i, c in enumerate((ORANGE, LIME, mix(CREAM, 0.5))):
        cx = x0 + (30 + i * 26) * S
        d.ellipse((cx - 8 * S, y + 18 * S, cx + 8 * S, y + 34 * S), fill=c)
    tf = font(FONT_MONO, 19)
    d.text((x0 + 120 * S, y + 15 * S), title_left, font=tf, fill=mix(CREAM, 0.55))
    d.text((x1 - 28 * S - tf.getlength(title_right), y + 15 * S), title_right, font=tf, fill=LIME)
    mf, mb = font(FONT_MONO, 25), font(FONT_MONO_B, 20)
    col_w = (x1 - x0) // 2
    for i, (method, path, status) in enumerate(rows):
        col, row = divmod(i, 3)
        cx = x0 + col * col_w + 30 * S
        cy = y + (74 + row * 46) * S
        d.rounded_rectangle((cx, cy + 2 * S, cx + 62 * S, cy + 34 * S), radius=6 * S, fill=LIME)
        d.text((cx + 31 * S - mb.getlength(method) / 2, cy + 6 * S), method, font=mb, fill=BG)
        d.text((cx + 80 * S, cy), path, font=mf, fill=CREAM)
        d.text((cx + col_w - 74 * S - mb.getlength(status), cy + 3 * S), status, font=mb, fill=ORANGE)


COPY = {
    'index': {
        'en': dict(badge='API OVERVIEW', lines=['YOUTUBE DATA', 'OVER HTTP.'],
                   sub='Search, metadata, music, lyrics, and downloads. One base URL, plain JSON.',
                   chips=['Search', 'Music', 'Lyrics', 'Download', 'Stream'], routes='routes'),
        'id': dict(badge='RINGKASAN API', lines=['DATA YOUTUBE', 'LEWAT HTTP.'],
                   sub='Cari, metadata, musik, lirik, dan unduhan. Satu base URL, JSON biasa.',
                   chips=['Cari', 'Musik', 'Lirik', 'Unduh', 'Stream'], routes='rute'),
    },
    'docs': {
        'en': dict(badge='DOCUMENTATION', lines=['API DOCS', '+ LIVE TESTER.'],
                   sub='Interactive reference for every endpoint. Fire real requests from the browser.',
                   head='reference', routes='routes'),
        'id': dict(badge='REFERENSI API', lines=['DOKUMENTASI', '+ TESTER LIVE.'],
                   sub='Referensi interaktif tiap endpoint. Kirim request asli langsung dari browser.',
                   head='referensi', routes='rute'),
    },
}

DOC_ROWS = [
    ('GET', '/api/search', '200'), ('GET', '/api/video', '200'), ('GET', '/api/music/lyrics', '200'),
    ('GET', '/api/trending', '200'), ('GET', '/api/download/v2', '200'), ('GET', '/api/download/stream', '206'),
]


def render(page, lang, count):
    c = COPY[page][lang]
    img, d = base(c['badge'])
    headline(d, c['lines'], 122, 112)
    if page == 'index':
        d.text((112 * S, 392 * S), c['sub'], font=font(FONT_TEXT, 27), fill=mix(CREAM, 0.72))
        cf = font(FONT_MONO_B, 22)
        x = 112 * S
        for i, word in enumerate(c['chips']):
            x = chip(d, x, 452 * S, word.upper(), cf, LIME if i == 0 else mix(CREAM, 0.55), tracking=2, filled=(i == 0)) + 14 * S
        mf = font(FONT_MONO, 24)
        d.text((112 * S, 556 * S), '$ curl -sL "$BASE/api/search?q=lofi"', font=mf, fill=mix(CREAM, 0.5))
        rf = font(FONT_MONO_B, 24)
        label = f'{count} {c["routes"]}'
        d.text((1128 * S - rf.getlength(label), 556 * S), label, font=rf, fill=LIME)
        equalizer(d, 888 * S, 350 * S, [34, 60, 44, 84, 52, 72, 40, 58], bar=20, gap=10)
    else:
        terminal(d, 380 * S, DOC_ROWS, f'{c["head"]}.json', f'{count} {c["routes"]}')
    out = img.resize((W // S, H // S), Image.LANCZOS)
    out = out.quantize(colors=48, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    path = OUT / f'{page}-{lang}.png'
    out.save(path, optimize=True)
    return path


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    count = route_count()
    for page in COPY:
        for lang in COPY[page]:
            p = render(page, lang, count)
            print(f'{p.relative_to(ROOT)}  {p.stat().st_size // 1024} KB')


if __name__ == '__main__':
    sys.exit(main())
