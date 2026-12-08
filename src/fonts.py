"""Download the serif fonts once into a local cache and return @font-face CSS pointing at them.

The page then renders without network, and friends' machines never call Google at render time.
"""
import hashlib
import re
import urllib.request
from pathlib import Path

CSS_URL = ('https://fonts.googleapis.com/css2?family=Bodoni+Moda:ital,opsz,wght@0,6..96,400..900;1,6..96,400..900'
           '&family=Cormorant+Garamond:ital,wght@0,300..700;1,300..700'
           '&family=Gloock'
           '&family=Instrument+Serif:ital@0;1'
           '&family=Noto+Serif+SC:wght@200..900&display=block')
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
CACHE = Path.home() / '.cache' / 'token-annual' / 'fonts'


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=30) as r:
        return r.read()


def local_css():
    CACHE.mkdir(parents=True, exist_ok=True)
    css_file = CACHE / ('fonts-' + hashlib.sha1(CSS_URL.encode()).hexdigest()[:10] + '.css')
    if css_file.exists():
        return css_file.read_text(encoding='utf-8')
    print('第一次运行，下载衬线字体（只这一次，之后离线出图）……')
    css = get(CSS_URL).decode()

    def fetch(m):
        url = m.group(1)
        dest = CACHE / (hashlib.sha1(url.encode()).hexdigest()[:16] + '.woff2')
        if not dest.exists():
            tmp = dest.with_suffix('.part')
            tmp.write_bytes(get(url))
            tmp.replace(dest)
        return f'url({dest.as_uri()})'

    css = re.sub(r'url\((https://fonts\.gstatic\.com/[^)]+)\)', fetch, css)
    css_file.write_text(css, encoding='utf-8')
    return css
