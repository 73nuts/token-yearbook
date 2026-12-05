"""Turn a usage summary (date, source, model, token counts) into yearbook numbers.

Input: {"records": [{date, source, model?, latest_time?, input_tokens, output_tokens,
cache_read_tokens, cache_creation_tokens, provider_total_tokens}]}.
"""
from collections import defaultdict
from datetime import date, timedelta

# USD per million tokens: input, output, cache read, cache write.
# Anthropic list prices (2026-11); cache read/write follow the 0.1x / 1.25x input rule
# unless the price sheet names a different cache-read price.
PRICES = {
    'claude-fable-5-2': (8, 40, .20, 10),
    'claude-fable-5-1': (10, 50, 1, 12.5),
    'claude-fable-5': (10, 50, 1, 12.5),
    'claude-opus-5-5': (4, 20, .20, 5),
    'claude-opus-5': (5, 25, .5, 6.25),
    'claude-opus-4-8': (5, 25, .5, 6.25),
    'claude-opus-4-7': (5, 25, .5, 6.25),
    'claude-opus-4-6': (5, 25, .5, 6.25),
    'claude-sonnet-5-5': (2, 10, .10, 2.5),
    'claude-sonnet-5': (2, 10, .2, 2.5),
    'claude-sonnet-4-6': (3, 15, .3, 3.75),
    'claude-haiku-5-5': (.1, .5, .01, .125),
    'claude-haiku-4-5': (1, 5, .1, 1.25),
}
SOURCES = {'claude': 'Claude Code', 'codex': 'Codex', 'cowork': 'Claude Cowork', 'gemini': 'Gemini CLI',
           'kimi': 'Kimi Code', 'opencode': 'OpenCode', 'openclaw': 'OpenClaw'}


def model_id(raw):
    """Drop a trailing date snapshot: claude-haiku-4-5-20251001 -> claude-haiku-4-5."""
    head, _, tail = (raw or '').rpartition('-')
    return head if len(tail) == 8 and tail.isdigit() else (raw or '')


def model_name(raw):
    raw = model_id(raw)
    if not raw:
        return '未标注'
    if raw.startswith('claude-'):
        parts = raw[7:].split('-')
        return parts[0].capitalize() + ' ' + '.'.join(parts[1:])
    if raw.startswith('gpt-'):
        return 'GPT-' + raw[4:]
    return raw


def cost(row):
    p = PRICES.get(model_id(row.get('model')))
    if not p:
        return None
    n = (row['input_tokens'], row['output_tokens'], row['cache_read_tokens'], row['cache_creation_tokens'])
    return sum(a * b for a, b in zip(n, p)) / 1e6


def night_minutes(hhmm):
    """Minutes after midnight, with 00:00-05:59 counted as the same night (24:00-29:59)."""
    h, m = map(int, hhmm.split(':'))
    return (h + 24 if h < 6 else h) * 60 + m


def build(summary, year):
    rows = [r for r in summary['records'] if r['date'].startswith(str(year)) and r.get('period') != 'year']
    if not rows:
        raise ValueError(f'{year} 年没有用量')
    daily, daily_cost, monthly = defaultdict(int), defaultdict(float), defaultdict(int)
    models, model_cost, tools = defaultdict(int), defaultdict(float), defaultdict(int)
    parts = defaultdict(int)
    latest, unpriced = None, set()
    for r in rows:
        t = r['provider_total_tokens']
        daily[r['date']] += t
        monthly[int(r['date'][5:7])] += t
        models[model_name(r.get('model'))] += t
        tools[SOURCES.get(r['source'], r['source'])] += t
        for k in ('input_tokens', 'output_tokens', 'cache_read_tokens', 'cache_creation_tokens'):
            parts[k] += r[k]
        c = cost(r)
        if c is None:
            unpriced.add(model_name(r.get('model')))
        else:
            daily_cost[r['date']] += c
            model_cost[model_name(r.get('model'))] += c
        if r.get('latest_time'):
            key = (night_minutes(r['latest_time']), r['date'])
            if latest is None or key > latest[0]:
                latest = (key, r['latest_time'], r['source'])

    days = sorted(d for d, t in daily.items() if t)
    streak = best = 1
    best_end = days[0]
    for a, b in zip(days, days[1:]):
        streak = streak + 1 if date.fromisoformat(b) - date.fromisoformat(a) == timedelta(days=1) else 1
        if streak > best:
            best, best_end = streak, b
    best_start = (date.fromisoformat(best_end) - timedelta(days=best - 1)).isoformat()
    peak = max(days, key=lambda d: daily[d])
    total = sum(daily.values())
    rank = lambda m: [{'name': k, 'tokens': v, 'share': v / total} for k, v in sorted(m.items(), key=lambda x: -x[1])]
    cache_share = parts['cache_read_tokens'] / total if total else 0
    hours = summary.get('hours')
    night = sum(hours[:6]) / sum(hours) if hours and sum(hours) else None
    return {
        'year': year,
        'total': total,
        'parts': dict(parts),
        'cache_share': cache_share,
        'cost': sum(daily_cost.values()),
        'unpriced': sorted(unpriced),
        'first': days[0], 'last': days[-1],
        'active_days': len(days),
        'streak': {'days': best, 'start': best_start, 'end': best_end},
        'peak': {'date': peak, 'tokens': daily[peak], 'cost': daily_cost.get(peak, 0)},
        'latest': None if latest is None else {'date': latest[0][1], 'time': latest[1], 'tool': SOURCES.get(latest[2], latest[2])},
        'monthly': [monthly.get(m, 0) for m in range(1, 13)],
        'daily': dict(daily),
        'models': rank(models),
        'model_cost': dict(model_cost),
        'tools': rank(tools),
        'hours': hours,
        'night': night,
        'colour': colour(best, latest and latest[1], len(days), total, daily[peak], cache_share, rank(models)[0], night),
    }


# The closing page, after NetEase's "music colour + a prophecy": a colour everyone is glad to own.
# Three rare colours come first, each behind a rule printed on the page; otherwise one of six,
# picked by when you work (night or day) and how (long streaks, big bursts, or steady).
RARE = [
    ('aurora', '极光紫', 'Aurora Violet', '#8E5CFF', '连续用满 100 天',
     '一百多天没停过。别人在等灵感，你在等明天快点来。', '2027 年，你会把坚持变成别人眼里的天赋。'),
    ('obsidian', '黑曜石', 'Obsidian', '#2E2A3A', '三成以上的 Token 用在凌晨 0 点到 6 点',
     '你的一年，有 {night}% 发生在凌晨。夜色就是你的颜色。', '2027 年，你在凌晨写下的东西，会在白天发光。'),
    ('gold', '鎏金', 'Molten Gold', '#E0A526', '一年用满 100 亿 Token',
     '这一年你用掉了 {total} Token。量变，已经在变成质变。', '2027 年，你花出去的每个 Token，都会连本带利回来。'),
]
COMMON = {
    ('night', 'long'): ('dawn', '破晓蓝', 'Daybreak Blue', '#3D5AFE', '你见过很多次天亮。别人醒来的时候，你已经把事情做完了。', '2027 年，你熬过的夜，都会变成作品上线的那一天。'),
    ('night', 'burst'): ('firework', '烟火橙', 'Firework Orange', '#FF6A2B', '平时安安静静，一点着就是一整夜。', '2027 年会有一个晚上，你做出连自己都惊讶的东西。'),
    ('night', 'steady'): ('moon', '月光银', 'Moonlight Silver', '#B9C2CF', '不赶，不慌，夜里慢慢磨一件东西。', '2027 年，你慢慢磨的那件东西，会被很多人看见。'),
    ('day', 'long'): ('evergreen', '常青绿', 'Evergreen', '#1F9D55', '每天都写一点。能一直走下去的人，最后都走得很远。', '2027 年，你会把一件小事做成大事。'),
    ('day', 'burst'): ('lightning', '闪电黄', 'Lightning Yellow', '#FFD12E', '平时不声不响，认真起来一天顶一个月。', '2027 年，你的下一次爆发，会被更多人记住。'),
    ('day', 'steady'): ('sky', '晴空蓝', 'Clear Sky', '#7CC4FF', '在白天，用清醒的脑子，做喜欢的事。', '2027 年，好运会在一个普通的下午来找你。'),
}


def palette():
    """Every colour in display order, for the legend on the colour page."""
    return [{'id': c[0], 'name': c[1], 'hex': c[3], 'rare': True} for c in RARE] + \
           [{'id': c[0], 'name': c[1], 'hex': c[3], 'rare': False} for c in COMMON.values()]


def colour(streak, latest, active_days, total, peak_tokens, cache_share, lead, night):
    """night: share of tokens used 00:00-05:59, or None when the summary has no hours."""
    late = latest and night_minutes(latest) >= 24 * 60
    nightly = night >= .15 if night is not None else late
    burst = peak_tokens / (total / active_days)
    rare = [c for c, hit in zip(RARE, (streak >= 100, night is not None and night >= .3, total >= 1e10)) if hit]
    if rare:
        cid, name, en, hex_, rule, line, prophecy = rare[0]
        tot = f'{total / 1e8:.0f} 亿'
        line = line.format(night=round(night * 100) if night is not None else 0, total=tot)
    else:
        how = 'long' if streak >= 30 else 'burst' if burst >= 4 else 'steady'
        cid, name, en, hex_, line, prophecy = COMMON[('night' if nightly else 'day', how)]
        rule = None
    tags = []
    if late:
        tags.append(f"{latest.lstrip('0')} 才睡")
    if streak >= 14:
        tags.append(f'连更 {streak} 天')
    if lead['share'] >= .35:
        tags.append(f"{lead['name']} 铁粉")
    if burst >= 3:
        tags.append(f'单日 {burst:.1f} 倍爆发')
    if cache_share >= .9:
        tags.append('上下文大户')
    if active_days >= 200:
        tags.append('全勤')
    return {'id': cid, 'name': name, 'en': en, 'hex': hex_, 'line': line, 'prophecy': prophecy, 'rule': rule,
            'tags': (tags or [f'用了 {active_days} 天'])[:3], 'burst': burst, 'palette': palette()}
