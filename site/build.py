"""Build the website: draw the made-up user's yearbook in every theme, copy the pages into public/.

    python3 site/build.py && cd site && npx wrangler@4 deploy
"""
import json
import shutil
import sys
from pathlib import Path

SITE = Path(__file__).parent
sys.path.insert(0, str(SITE.parent / 'src'))
import fonts  # noqa: E402
import render  # noqa: E402

build, img = SITE / 'build', SITE / 'public' / 'img'
shutil.rmtree(build, ignore_errors=True)
shutil.rmtree(img, ignore_errors=True)
build.mkdir()
render.render(json.load(open(SITE / 'demo-summary.json')), 2026, render.THEMES, build, 1)
for theme in render.THEMES:
    (img / theme).mkdir(parents=True)
    for f in (build / 'share' / theme).glob('*.jpg'):
        if f.name != 'long.jpg':
            shutil.copy(f, img / theme / f.name)

# Half-size copies (t01.jpg ...) for the landing page, which shows dozens of pages moving at once.
from PIL import Image  # noqa: E402
for f in sorted(img.glob('*/0?.jpg')):
    small = Image.open(f)
    small.thumbnail((540, 675))
    small.save(f.with_name('t' + f.name), quality=82)

# The page the website fills in the visitor's browser: the same template as the command line,
# with fonts served from this site and the stats code inlined.
fonts_dir = SITE / 'public' / 'fonts'
shutil.rmtree(fonts_dir, ignore_errors=True)
fonts_dir.mkdir()
css = fonts.local_css()
for f in fonts.CACHE.glob('*.woff2'):
    if f.as_uri() in css:
        shutil.copy(f, fonts_dir / f.name)
        css = css.replace(f.as_uri(), f'/fonts/{f.name}')
(SITE / 'public' / 'fonts.css').write_text(css, encoding='utf-8')  # the landing page uses the same fonts
src = SITE.parent / 'src'
page = (src / 'template.html').read_text(encoding='utf-8').replace('/*FONTS*/', css)
page = page.replace('/*STATS*/', (src / 'stats.js').read_text(encoding='utf-8'))
page = page.replace('</body>', '<script src="/vendor/html-to-image.js"></script><script src="/app/export.js"></script>\n</body>')
(SITE / 'public' / 'app' / 'page.html').write_text(page, encoding='utf-8')
shutil.copy(SITE / 'demo-summary.json', SITE / 'public' / 'app' / 'demo.json')
