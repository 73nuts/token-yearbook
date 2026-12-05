# token-yearbook (for Claude)

Ledger: `~/.claude/GAME.md`. Line T-029, requirements and open decisions in `~/.claude/games/tasks/T-029-token-yearbook.md` — that table is the acceptance bar; read it first. `.claude/activeContext.md` loads at start; it says where things stand.

## Architecture rules

1. Local-first: collectors read only date, tool, model and token counts from local logs; never chat text, code, paths or session ids. No network in the collector, no background process, no login.
2. One bad record skips that record and is counted, never the whole source. Missing data is reported as missing, never estimated.
3. The long image is rendered locally from the summary JSON (1080 px wide PNG). Any hosted page or upload is optional and an owner decision.

## Design

Not bound by `~/projects/design-language`. The owner wants the most beautiful, most shareable design in the industry; the only fixed rule is elegant serif type for Chinese, Latin and figures. Study the reference site and the most-shared year-in-review products page by page before the first mock-up, and show the owner mock-ups before building the full set.

## Gates

Pushing to a public repo, publishing a package, and charging money need the owner's explicit go.

Reference data: `~/Documents/token-yearbook-2026.json` (owner's own 2026 export from the reference site's exporter; do not overwrite).
