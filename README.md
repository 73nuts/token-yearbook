# Token 时报

你和 AI 的一年，画成一套能发朋友圈的图：9 张单页正好拼成九宫格，也能合成一张长图。结尾送你一种年度颜色，其中三种是稀有色。

**最快的用法**：用电脑打开 https://tokens.fatecandle.com ，点「生成我的年度报告」，选 `.claude/projects`（用 Codex 的再加 `.codex/sessions`），三十秒出图，一页一屏往下翻。日志只在你的浏览器里读，不点分享，什么都不上传；点「生成我的专属链接」才把数字和一张小卡存到网站上，换来一个 `tokens.fatecandle.com/r/` 开头的链接，在生成它的电脑上随时可以删掉。

喜欢命令行的话：

```bash
git clone https://github.com/73nuts/token-yearbook && cd token-yearbook && python3 yearbook.py
```

跑完会打开 `out/share/`，每套样式一个文件夹：`01.jpg` 到 `09.jpg` 是九宫格，`long.jpg` 是长图。命令行版需要 Python 3 和 Google Chrome；出 JPG 还要 Pillow（`pip3 install pillow`）。

## 读了什么

只读 Claude Code（`~/.claude/projects`）、Claude Cowork（`~/Library/Application Support/Claude/local-agent-mode-sessions`）、Codex（`~/.codex/sessions`）、Gemini CLI（`~/.gemini/tmp`）和 Kimi Code（`~/.kimi-code/sessions`）日志里的日期、时刻、模型和 Token 数。不读、不存、不显示聊天内容和文件路径，不联网，不装后台。某个工具没装就跳过；读不了的行跳过并告诉你跳了几行，不估算。

## 和朋友比

两人各存一份只有数字的小文件（网页上点「存下我的数字」，命令行版是 `out/summary-<年份>.json`），里面只有日期、钟点、工具、模型和 Token 数。互相发给对方，在网页上点「导入 TA 的数字」，或者跑：

```bash
python3 yearbook.py --vs 朋友的summary.json
```

会多出一页：你们俩的颜色，谁更能聊、谁更能熬、谁更坚持。

## 样式

七套，各有各的颜色和画面：Aura（黑底流光，跟着你的年度颜色变色）、Sunset（落日）、Candy（糖果）、Garden（花园）、Sky（气球）、Citrus（柑橘）、Vinyl（唱片）。只要一套就加 `--themes candy`。

每套还有一张方形小卡 `card.jpg`，适合发 X 和即刻。

## 许可

MIT。随便用、随便改，留着 LICENSE 就行。
