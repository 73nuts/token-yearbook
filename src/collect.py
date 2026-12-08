"""Read local AI coding-tool logs and keep only date, hour, tool, model and token counts.

Nothing else leaves a log line: no prompt, reply, file path, project name or session id is kept,
printed or written. No network, no background process. A line that cannot be read is skipped
and counted; a tool whose logs are missing is reported as missing, never estimated.

Sources:
  Claude Code  ~/.claude/projects/**/*.jsonl (and $CLAUDE_CONFIG_DIR/projects)
               one assistant message per (message.id, requestId); the same message can be written
               several times (streamed blocks, resumed sessions), some copies with all-zero usage,
               so the copy with the most tokens wins, the earliest on a tie. File order never matters.
  Claude Cowork  ~/Library/Application Support/Claude/local-agent-mode-sessions (Windows: %APPDATA%/Claude/...)
               each session folder local_*/ holds a Claude Code transcript under .claude/projects/;
               read with the Claude Code rules. The audit.jsonl beside it is not read.
  Codex        ~/.codex/sessions/**/*.jsonl (and $CODEX_HOME/sessions)
               token_count events carry a running total per session; usage is the increase.
  Kimi Code    ~/.kimi-code/sessions/*/session_*/agents/*/wire.jsonl (and $KIMI_CODE_DIR, $KIMI_CODE_HOME)
               usage.record lines with usageScope "turn"; an exact repeat in the same file
               (same time, model and counts) is written twice by the tool and counted once.

A model name keeps only what identifies the model: a "[1m]" context marker and a "vendor/" prefix
are dropped, so the price list and the share link see a plain id.
"""
import json
import os
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

HOME = Path.home()


def local(ts):
    """ISO UTC timestamp -> local naive datetime."""
    return datetime.fromisoformat(ts.replace('Z', '+00:00')).astimezone().replace(tzinfo=None)


def model_id(raw):
    """claude-opus-4-8[1m] -> claude-opus-4-8; kimi-code/k3 -> k3."""
    return raw.split('[')[0].rsplit('/', 1)[-1] if isinstance(raw, str) else raw


def files(roots, keep=lambda f: True):
    seen = set()
    for root in roots:
        if root.is_dir():
            for f in root.rglob('*.jsonl'):
                key = f.resolve()
                if key not in seen and keep(f):
                    seen.add(key)
                    yield f


def claude(year):
    roots = [HOME / '.claude' / 'projects', HOME / '.config' / 'claude' / 'projects']
    if os.environ.get('CLAUDE_CONFIG_DIR'):
        roots.insert(0, Path(os.environ['CLAUDE_CONFIG_DIR']) / 'projects')
    return transcripts(files(roots), year)


def cowork(year):
    roots = [HOME / 'Library' / 'Application Support' / 'Claude' / 'local-agent-mode-sessions']
    if os.environ.get('APPDATA'):
        roots.append(Path(os.environ['APPDATA']) / 'Claude' / 'local-agent-mode-sessions')
    return transcripts(files(roots, lambda f: '/.claude/projects/' in f.as_posix()), year)


def transcripts(paths, year):
    """Claude Code transcript rules, shared by Claude Code and Claude Cowork."""
    msgs, bad, found = {}, 0, False
    for f in paths:
        found = True
        try:
            fh = f.open(encoding='utf-8', errors='replace')
        except OSError:
            bad += 1
            continue
        with fh:
            for line in fh:
                if '"usage"' not in line or '"assistant"' not in line or str(year) not in line:
                    continue
                try:
                    o = json.loads(line)
                    m = o['message']
                    u = m['usage']
                    if o.get('type') != 'assistant' or m.get('model') in (None, '<synthetic>'):
                        continue
                    t = local(o['timestamp'])
                    if t.year != year:
                        continue
                    n = (int(u.get('input_tokens') or 0), int(u.get('output_tokens') or 0),
                         int(u.get('cache_read_input_tokens') or 0), int(u.get('cache_creation_input_tokens') or 0))
                    key, have = (m.get('id'), o.get('requestId')), msgs.get((m.get('id'), o.get('requestId')))
                    if have is None or (sum(n), have[0]) > (sum(have[2]), t):
                        msgs[key] = (t, model_id(m['model']), n)
                except (ValueError, KeyError, TypeError, AttributeError):
                    bad += 1
    events = [(t, model, *n, sum(n)) for t, model, n in msgs.values()]
    return events, bad, found


def codex(year):
    roots = [HOME / '.codex' / 'sessions']
    if os.environ.get('CODEX_HOME'):
        roots.insert(0, Path(os.environ['CODEX_HOME']) / 'sessions')
    events, bad, found = [], 0, False
    for f in files(roots):
        found = True
        model, prev = None, None
        try:
            fh = f.open(encoding='utf-8', errors='replace')
        except OSError:
            bad += 1
            continue
        with fh:
            for line in fh:
                if '"turn_context"' not in line and '"token_count"' not in line:
                    continue
                try:
                    o = json.loads(line)
                    p = o.get('payload') or {}
                    if o.get('type') == 'turn_context':
                        model = model_id(p.get('model')) or model
                        continue
                    if p.get('type') != 'token_count' or not p.get('info'):
                        continue
                    tot = p['info']['total_token_usage']
                    cur = (tot['input_tokens'], tot.get('cached_input_tokens', 0), tot['output_tokens'], tot['total_tokens'])
                    d = cur if prev is None else tuple(a - b for a, b in zip(cur, prev))
                    prev = cur
                    if d[3] <= 0:
                        continue
                    t = local(o['timestamp'])
                    if t.year == year:
                        # Codex counts cached input inside input_tokens; split it out like Claude does.
                        events.append((t, model or 'gpt', d[0] - d[1], d[2], d[1], 0, d[3]))
                except (ValueError, KeyError, TypeError, AttributeError):
                    bad += 1
    return events, bad, found


def kimi(year):
    roots = [Path(p) for v in ('KIMI_CODE_DIR', 'KIMI_CODE_HOME') for p in os.environ.get(v, '').split(os.pathsep) if p]
    roots = [r if r.name == 'sessions' else r / 'sessions' for r in roots + [HOME / '.kimi-code']]
    events, bad, found = [], 0, False
    for f in files(roots, lambda f: f.name == 'wire.jsonl' and f.parent.parent.name == 'agents'):
        found, seen = True, set()
        try:
            fh = f.open(encoding='utf-8', errors='replace')
        except OSError:
            bad += 1
            continue
        with fh:
            for line in fh:
                if '"usage.record"' not in line:
                    continue
                try:
                    o = json.loads(line)
                    if o.get('type') != 'usage.record' or o.get('usageScope') != 'turn':
                        continue
                    u = o['usage']
                    n = (int(u.get('inputOther') or 0), int(u.get('output') or 0),
                         int(u.get('inputCacheRead') or 0), int(u.get('inputCacheCreation') or 0))
                    key = (o['time'], o.get('model'), n)
                    if sum(n) <= 0 or key in seen:
                        continue
                    seen.add(key)
                    t = local(o['time'])
                    if t.year == year:
                        events.append((t, model_id(o.get('model')) or 'kimi', *n, sum(n)))
                except (ValueError, KeyError, TypeError, AttributeError):
                    bad += 1
    return events, bad, found


SOURCES = {'claude': claude, 'cowork': cowork, 'codex': codex, 'kimi': kimi}
NAMES = {'claude': 'Claude Code', 'cowork': 'Claude Cowork', 'codex': 'Codex', 'kimi': 'Kimi Code'}


def summary(year):
    """Summary in the same record shape the renderer reads, plus a 24-hour histogram."""
    rows = defaultdict(lambda: [0, 0, 0, 0, 0, None])
    hours, missing, skipped = [0] * 24, [], {}
    for name, read in SOURCES.items():
        events, bad, found = read(year)
        if not found:
            missing.append(name)
            continue
        if bad:
            skipped[name] = bad
        for t, model, *n in events:
            r = rows[(t.strftime('%Y-%m-%d'), name, model)]
            for k in range(5):
                r[k] += n[k]
            hm = t.strftime('%H:%M')
            # the latest moment of a day counts 00:00-05:59 as the night before running on
            if r[5] is None or (int(hm[:2]) + 24 * (int(hm[:2]) < 6), hm) > (int(r[5][:2]) + 24 * (int(r[5][:2]) < 6), r[5]):
                r[5] = hm
            hours[t.hour] += n[4]
    records = [{'date': d, 'source': s, 'model': m, 'input_tokens': r[0], 'output_tokens': r[1],
                'cache_read_tokens': r[2], 'cache_creation_tokens': r[3], 'provider_total_tokens': r[4],
                'latest_time': r[5]} for (d, s, m), r in sorted(rows.items())]
    return {'schema': 'token-yearbook/1', 'year': year, 'generated_at': datetime.now().isoformat(timespec='seconds'),
            'records': records, 'hours': hours, 'missing_sources': missing, 'skipped_lines': skipped}


if __name__ == '__main__':
    import sys
    s = summary(int(sys.argv[1]) if len(sys.argv) > 1 else datetime.now().year)
    json.dump(s, sys.stdout, ensure_ascii=False, indent=1)
