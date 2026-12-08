"""Build the website: draw the made-up user's yearbook in every theme, copy the pages into public/.

    python3 site/build.py && cd site && npx wrangler@4 deploy
"""
import json
import shutil
import sys
from pathlib import Path

SITE = Path(__file__).parent
sys.path.insert(0, str(SITE.parent / 'src'))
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
