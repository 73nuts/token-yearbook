"""A made-up user for the website's sample images, so no real person's usage is published.

Deterministic: the same seed draws the same year every time.
"""
import json
import random
from datetime import date, timedelta
from pathlib import Path

rnd = random.Random(2026)
records, hours = [], [0] * 24
shape = [0, 0, 1, 2, 1, 3, 2, 4, 6, 8, 10, 9]           # how busy each month is, Jan..Dec
for d in (date(2026, 1, 1) + timedelta(n) for n in range(339)):   # up to Dec 5
    w = shape[d.month - 1]
    if not w or rnd.random() > .25 + .07 * w:
        continue
    tokens = int(rnd.lognormvariate(17.6 + .12 * w, .55))
    if d == date(2026, 10, 24):
        tokens *= 6                                          # one very special day
    model = rnd.choices(['claude-sonnet-5-5', 'claude-opus-5-5', 'gpt-5.4'], [6, 3, 1])[0]
    late = rnd.random() < .18
    h = rnd.choice([0, 1, 2]) if late else rnd.choice(range(9, 24))
    latest = f'{h:02d}:{rnd.randrange(60):02d}' if d != date(2026, 11, 2) else '03:17'
    read, created = int(tokens * .93), int(tokens * .04)
    out = int(tokens * .012)
    records.append({'date': d.isoformat(), 'source': 'codex' if model.startswith('gpt') else 'claude', 'model': model,
                    'input_tokens': tokens - read - created - out, 'output_tokens': out, 'cache_read_tokens': read,
                    'cache_creation_tokens': created, 'provider_total_tokens': tokens, 'latest_time': latest})
    for k in range(6):
        hours[rnd.choice([10, 11, 14, 15, 16, 20, 21, 22, 23, 0, 1])] += tokens // 6
json.dump({'schema': 'token-yearbook/1', 'year': 2026, 'records': records, 'hours': hours,
           'missing_sources': [], 'skipped_lines': {}},
          open(Path(__file__).parent / 'demo-summary.json', 'w'), ensure_ascii=False)
