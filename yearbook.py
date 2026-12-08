"""One command: read this computer's AI coding-tool usage, draw the year, open the folder.

  python3 yearbook.py                      this year, every style
  python3 yearbook.py --vs friend.json     add a page comparing you with a friend's summary
  python3 yearbook.py --from summary.json  draw from a summary made earlier

Your own summary is saved as out/summary-<year>.json: only dates, hours, tools, models and token
counts. That file is what you send a friend for --vs.
"""
import argparse
import json
import subprocess
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent / 'src'))
import collect  # noqa: E402
import render  # noqa: E402

ROOT = Path(__file__).parent


def main():
    ap = argparse.ArgumentParser(description='Token 时报')
    ap.add_argument('--year', type=int, default=date.today().year)
    ap.add_argument('--from', dest='src', help='用之前导出的汇总 JSON 出图')
    ap.add_argument('--vs', help='朋友的 summary JSON，加一页两人对比')
    ap.add_argument('--themes', default=','.join(render.THEMES))
    ap.add_argument('--scale', type=float, default=2)
    ap.add_argument('--out', default=str(ROOT / 'out'))
    ap.add_argument('--no-open', action='store_true', help='画完不打开文件夹')
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    if a.src:
        summary = json.loads(Path(a.src).read_text(encoding='utf-8'))
    else:
        print('正在读本机的用量记录，只读日期、时刻、工具、模型和 Token 数……')
        summary = collect.summary(a.year)
        (out / f'summary-{a.year}.json').write_text(json.dumps(summary, ensure_ascii=False), encoding='utf-8')
        for s in summary['missing_sources']:
            print(f'  没找到 {collect.NAMES[s]} 的记录，跳过')
        for s, n in summary['skipped_lines'].items():
            print(f'  {collect.NAMES[s]} 有 {n} 行读不了，已跳过')
    if not any(r['date'].startswith(str(a.year)) for r in summary['records']):
        sys.exit(f'没找到 {a.year} 年的用量。现在能读 Claude Code、Claude Cowork、Codex、Gemini CLI、Kimi Code 的记录；'
                 '这几个都没用过的话，暂时还画不出来。')
    friend = json.loads(Path(a.vs).read_text(encoding='utf-8')) if a.vs else None
    share = render.render(summary, a.year, a.themes.split(','), out, a.scale, friend)
    print(f'\n好了。九宫格和长图在 {share}')
    if sys.platform == 'darwin' and not a.no_open:
        subprocess.run(['open', str(share)])


if __name__ == '__main__':
    main()
