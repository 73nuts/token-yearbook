"""Render the yearbook: summary JSON -> HTML per theme -> PNG via headless Chrome -> share JPGs.

Usage: python3 src/render.py SUMMARY.json [--year 2026] [--themes noir,folio,cloth,zine] [--scale 2] [--out out/]

Share files land in out/share/<theme>/: long.jpg (1080 wide, for chats that take one tall image)
and 01.jpg ... 09.jpg (one 1080x1350 page each, for carousels). They need Pillow.
"""
import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

import fonts
import stats

HERE = Path(__file__).parent
THEMES = ('noir', 'folio', 'cloth', 'zine')
PAGE_H = 1350
CHROME = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'google-chrome', 'chromium', 'chrome']


def chrome():
    for c in CHROME:
        if Path(c).exists() or shutil.which(c):
            return c
    sys.exit('需要 Google Chrome 或 Chromium 来出图。')


def share(png, folder, pages):
    try:
        from PIL import Image
    except ImportError:
        print('没装 Pillow，跳过分享用的 JPG：pip3 install pillow')
        return
    folder.mkdir(parents=True, exist_ok=True)
    im = Image.open(png).convert('RGB')
    im = im.resize((1080, pages * PAGE_H), Image.LANCZOS)
    for q in (84, 78, 72, 66):  # WeChat and X recompress anything much over 1 MB
        im.save(folder / 'long.jpg', quality=q, optimize=True, progressive=True)
        if (folder / 'long.jpg').stat().st_size < 1_000_000:
            break
    for i in range(pages):
        im.crop((0, i * PAGE_H, 1080, (i + 1) * PAGE_H)).save(folder / f'{i + 1:02d}.jpg', quality=92, optimize=True)
    print(folder)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('summary')
    ap.add_argument('--year', type=int, default=2026)
    ap.add_argument('--themes', default=','.join(THEMES))
    ap.add_argument('--scale', type=float, default=2)
    ap.add_argument('--out', default=str(HERE.parent / 'out'))
    a = ap.parse_args()
    data = stats.build(json.loads(Path(a.summary).read_text(encoding='utf-8')), a.year)
    pages = 9 if data['latest'] else 8
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    template = (HERE / 'template.html').read_text(encoding='utf-8').replace('/*FONTS*/', fonts.local_css())
    for theme in a.themes.split(','):
        html = out / f'yearbook-{a.year}-{theme}.html'
        html.write_text(template.replace('/*DATA*/null', json.dumps(data, ensure_ascii=False))
                        .replace("/*THEME*/'noir'", json.dumps(theme)), encoding='utf-8')
        png = out / f'yearbook-{a.year}-{theme}.png'
        subprocess.run([chrome(), '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
                        f'--force-device-scale-factor={a.scale}', f'--window-size=1080,{pages * PAGE_H}',
                        '--virtual-time-budget=20000', f'--screenshot={png}', html.resolve().as_uri()],
                       check=True, capture_output=True)
        print(png)
        share(png, out / 'share' / theme, pages)


if __name__ == '__main__':
    main()
