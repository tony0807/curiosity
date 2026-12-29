# 每日好奇心讲透

每天讲透一个知识点：提问式标题 → 一句话结论 → 讲透正文（背景 / 机制拆解 / 反直觉延伸）→ 「和你的关系」→ 来源链接。

- 站点由本地脚本 `publish.py` 生成，内容源文件在 `content/`（JSON）
- 新增一篇文章：写 `content/YYYY-MM-DD.json`，运行 `python3 publish.py content/YYYY-MM-DD.json`，提交推送后 GitHub Pages 自动发布
- 推送微信的通知格式：标题 + 一句话总结 + 文章链接 `https://tony0807.github.io/curiosity/articles/YYYY-MM-DD.html`
- 内容规范：所有数字与事实必须经 WebSearch 现查核实；术语必须解释；正文 1000-1500 字；每篇至少 2 种可视化
- 支持的可视化类型（sections 的 type 字段）：`mermaid`（静态流程图）、`echarts`（动态数据图，本地托管）、`steps`（分步动态讲解器）、`details`（折叠深入面板）、`table`（对比表）、`h2/p/quote/list`
- **隐私铁律**：内容仅基于公网检索，严禁引用任何私人文档、工作资料或聊天记录中的具体内容
