"""Draw the yearbook: summary -> HTML per theme -> PNG via headless Chrome -> share JPGs.

Share files land in out/share/<theme>/: 01.jpg ... 09.jpg (one 1080x1350 page each, a WeChat
nine-grid), long.jpg (the same pages as one tall image, plus the comparison page when there is
one), card.jpg (1080x1080) and, with a friend's summary, vs.jpg. They need Pillow.
Run it through yearbook.py.
"""
import json
import shutil
import subprocess
import sys
from pathlib import Path

import fonts

HERE = Path(__file__).parent
THEMES = ('aura', 'sunset', 'candy', 'garden', 'sky', 'citrus', 'vinyl')
PAGE_H = 1350
CHROME = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'google-chrome', 'chromium', 'chrome']


def chrome():
    for c in CHROME:
        if Path(c).exists() or shutil.which(c):
            return c
    sys.exit('需要 Google Chrome 或 Chromium 来出图。')


def share(parts, folder, pages, card, vs=None):
    try:
        from PIL import Image
    except ImportError:
        print('没装 Pillow，跳过分享用的 JPG：pip3 install pillow')
        return
    folder.mkdir(parents=True, exist_ok=True)
    im, y = Image.new('RGB', (1080, pages * PAGE_H)), 0
    for png, n in parts:  # the pages come in several shots; join them back into one column
        im.paste(Image.open(png).convert('RGB').resize((1080, n * PAGE_H), Image.LANCZOS), (0, y))
        y += n * PAGE_H
    if vs:  # the comparison page is shot on its own and joined on here
        whole = Image.new('RGB', (1080, (pages + 1) * PAGE_H))
        whole.paste(im, (0, 0))
        whole.paste(Image.open(vs).convert('RGB').resize((1080, PAGE_H), Image.LANCZOS), (0, pages * PAGE_H))
        im, pages = whole, pages + 1
    for q in (84, 78, 72, 66):  # WeChat and X recompress anything much over 1 MB
        im.save(folder / 'long.jpg', quality=q, optimize=True, progressive=True)
        if (folder / 'long.jpg').stat().st_size < 1_000_000:
            break
    Image.open(card).convert('RGB').resize((1080, 1080), Image.LANCZOS).save(folder / 'card.jpg', quality=92, optimize=True)
    for i in range(pages):  # a tenth page (the comparison) stays out of the nine-grid
        name = f'{i + 1:02d}.jpg' if i < 9 else 'vs.jpg'
        im.crop((0, i * PAGE_H, 1080, (i + 1) * PAGE_H)).save(folder / name, quality=92, optimize=True)


def shot(html, png, height, scale, part=''):
    subprocess.run([chrome(), '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
                    f'--force-device-scale-factor={scale}', f'--window-size=1080,{height}',
                    '--virtual-time-budget=20000', f'--screenshot={png}', html.resolve().as_uri() + part],
                   check=True, capture_output=True)


def render(summary, year, themes, out, scale=2, friend=None):
    late = any(r.get('latest_time') for r in summary['records'] if r['date'].startswith(str(year)))
    pages = 9 if late else 8
    fill = {'/*FONTS*/': fonts.local_css(), '/*STATS*/': (HERE / 'stats.js').read_text(encoding='utf-8'),
            '/*SUMMARY*/null': json.dumps(summary, ensure_ascii=False), '/*YEAR*/0': str(year),
            '/*FRIEND*/null': json.dumps(friend, ensure_ascii=False)}
    template = (HERE / 'template.html').read_text(encoding='utf-8')
    for k, v in fill.items():
        template = template.replace(k, v)
    for theme in themes:
        filled = template.replace("/*THEME*/'aura'", json.dumps(theme))
        html, card_html = out / f'yearbook-{year}-{theme}.html', out / f'card-{year}-{theme}.html'
        html.write_text(filled, encoding='utf-8')
        card_html.write_text(filled.replace('/*CARD*/false', 'true'), encoding='utf-8')
        card, parts = card_html.with_suffix('.png'), []
        # Headless Chrome paints at most 16384 px in one shot (the GPU texture limit; 2026-12 on
        # Chrome 158 a nine-page shot at scale 2 came out white from page 7), so the pages go in
        # several shots, each starting at page #from-N.
        per = max(1, 16384 // round(PAGE_H * scale))
        for start in range(1, pages + 1, per):
            n = min(per, pages + 1 - start)
            parts.append((html.with_name(f'{html.stem}-{start:02d}.png'), n))
            shot(html, parts[-1][0], n * PAGE_H, scale, f'#from-{start}')
        vs = friend and html.with_name(f'vs-{year}-{theme}.png')
        if vs:
            shot(html, vs, PAGE_H, scale, f'#from-{pages + 1}')
        shot(card_html, card, 1080, scale)
        print(f'  {theme} 画好了')
        share(parts, out / 'share' / theme, pages, card, vs)
    return out / 'share'
