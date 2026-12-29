# 每日好奇心讲透

每天讲透一个知识点：提问式标题 → 一句话结论 → 讲透正文（背景 / 机制拆解 / 反直觉延伸）→ 「和你的关系」→ 来源链接。

- 站点由本地脚本 `publish.py` 生成，内容源文件在 `content/`（JSON）
- 新增一篇文章：写 `content/YYYY-MM-DD.json`，运行 `python3 publish.py content/YYYY-MM-DD.json`，提交推送后 GitHub Pages 自动发布
- 推送微信的通知格式：标题 + 一句话总结 + 文章链接 `https://tony0807.github.io/curiosity/articles/YYYY-MM-DD.html`
- 内容规范：所有数字与事实必须经 WebSearch 现查核实；术语必须解释；每条至少 1 个图解（mermaid）或对比表；正文 1000-1500 字
