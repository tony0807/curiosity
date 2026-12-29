#!/usr/bin/env python3
"""好奇心讲透站点发布器。用法: python3 publish.py content/YYYY-MM-DD.json
输出两路：GitHub Pages 镜像（本目录）+ Qoder Sites 站点（chat/curiosity-site/web）。"""
import html
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).parent
TEMPLATE = (ROOT / "template.html").read_text(encoding="utf-8")
# Qoder Sites 项目 web 目录（会话工作区内的固定路径）
SITE_WEB = Path("/Users/tony/ai-app/chat/curiosity-site/web")
# 主站文章地址前缀（首次发布后填入，如 https://xxx.qoder.site/articles）；
# 非空时镜像站页面的「AI 伴读」按钮会跳转主站对应文章。
SITE_ARTICLE_BASE = "https://curiosity-g3fpnjdxbtb.qoder.website/articles"


def esc(s):
    return html.escape(str(s), quote=False)


def render_section(sec):
    t = sec["type"]
    if t == "h2":
        return f"<h2>{esc(sec['text'])}</h2>"
    if t == "p":
        return f"<p>{esc(sec['text'])}</p>"
    if t == "quote":
        return f"<blockquote>{esc(sec['text'])}</blockquote>"
    if t == "list":
        items = "".join(f"<li>{esc(i)}</li>" for i in sec["items"])
        return f"<ul>{items}</ul>"
    if t == "mermaid":
        label = esc(sec.get("label", "图解"))
        return (f'<div class="diagram"><div class="diagram-label">{label}</div>'
                f'<pre class="mermaid">{esc(sec["code"])}</pre></div>')
    if t == "echarts":
        label = esc(sec.get("label", "动态图解"))
        opt = html.escape(json.dumps(sec["option"], ensure_ascii=False), quote=True)
        return (f'<div class="diagram"><div class="diagram-label">{label}</div>'
                f'<div class="chart" style="height:320px" data-option="{opt}"></div></div>')
    if t == "steps":
        label = esc(sec.get("label", "分步讲解"))
        data = html.escape(json.dumps(sec["steps"], ensure_ascii=False), quote=True)
        return (f'<div class="steps" data-steps="{data}">'
                f'<div class="steps-head">{label}</div><div class="steps-body"></div>'
                f'<div class="steps-nav"><button class="step-prev">上一步</button>'
                f'<span class="steps-progress"></span>'
                f'<button class="step-next">下一步</button></div></div>')
    if t == "details":
        links = "".join(
            f'<a href="{esc(i["url"])}">{esc(i["title"])}'
            f'{(" — "+esc(i["note"])) if i.get("note") else ""}</a>'
            for i in sec["items"])
        return (f'<details class="dive"><summary>{esc(sec["summary"])}</summary>'
                f'<div class="dive-body">{links}</div></details>')
    if t == "table":
        head = "".join(f"<th>{esc(h)}</th>" for h in sec["headers"])
        rows = "".join(
            "<tr>" + "".join(f"<td>{esc(c)}</td>" for c in r) + "</tr>"
            for r in sec["rows"])
        return f"<table><tr>{head}</tr>{rows}</table>"
    raise ValueError(f"未知段落类型: {t}")


def build_article(content, chat_home=""):
    body = "".join(render_section(s) for s in content["sections"])
    sources = "".join(
        f'<li><a href="{esc(s["url"])}">{esc(s["title"])}</a></li>'
        for s in content["sources"])
    return (TEMPLATE
            .replace("{{TITLE}}", esc(content["title"]))
            .replace("{{DATE}}", esc(content["date"]))
            .replace("{{SUMMARY}}", esc(content["summary"]))
            .replace("{{BODY}}", body)
            .replace("{{RELATION}}", esc(content["relation"]))
            .replace("{{SOURCES}}", sources)
            .replace("{{CHAT_HOME}}", esc(chat_home)))


def build_index(items):
    lis = "".join(
        f'<li><a href="articles/{i["date"]}.html">{esc(i["title"])}</a>'
        f'<span class="d">{esc(i["date"])}</span></li>' for i in items)
    css = """
    body{font-family:-apple-system,"PingFang SC","Noto Sans SC",sans-serif;
      background:#faf9f7;color:#1f2328;max-width:40rem;margin:0 auto;padding:3rem 1.25rem;line-height:1.8}
    h1{font-size:1.6rem;border-bottom:2px solid #1f2328;padding-bottom:.5rem}
    ul{list-style:none;padding:0}
    li{padding:.7rem 0;border-bottom:1px solid #e8e4dd;display:flex;justify-content:space-between;gap:1rem}
    a{color:#b4552d;text-decoration:none;font-weight:500}
    .d{color:#6b7280;font-size:.85rem;white-space:nowrap}
    p{color:#6b7280}
    """
    return (f"<!DOCTYPE html><html lang='zh-CN'><head><meta charset='UTF-8'>"
            f"<meta name='viewport' content='width=device-width,initial-scale=1'>"
            f"<title>每日好奇心讲透 · 归档</title><style>{css}</style></head>"
            f"<body><h1>每日好奇心讲透</h1><p>每天讲透一个知识点。</p>"
            f"<ul>{lis}</ul></body></html>")


def main():
    if len(sys.argv) != 2:
        sys.exit("用法: python3 publish.py content/YYYY-MM-DD.json")
    src = ROOT / sys.argv[1]
    content = json.loads(src.read_text(encoding="utf-8"))
    d = content["date"]
    # GitHub Pages 镜像：AI 伴读按钮跳主站（SITE_ARTICLE_BASE 未配置时原位降级）
    chat_home = f"{SITE_ARTICLE_BASE}/{d}.html" if SITE_ARTICLE_BASE else ""
    (ROOT / "articles").mkdir(exist_ok=True)
    (ROOT / f"articles/{d}.html").write_text(build_article(content, chat_home), encoding="utf-8")

    items = []
    for f in sorted((ROOT / "content").glob("*.json"), reverse=True):
        c = json.loads(f.read_text(encoding="utf-8"))
        items.append({"date": c["date"], "title": c["title"]})
    (ROOT / "index.html").write_text(build_index(items), encoding="utf-8")

    # Qoder Sites 站点：本页内嵌 AI 伴读（chat_home 留空 = 同源对话）
    note = f"已生成 articles/{d}.html 与 index.html（共 {len(items)} 篇）"
    if SITE_WEB.exists():
        (SITE_WEB / "articles").mkdir(exist_ok=True)
        (SITE_WEB / f"articles/{d}.html").write_text(build_article(content, ""), encoding="utf-8")
        site_items = items
        (SITE_WEB / "index.html").write_text(build_index(site_items), encoding="utf-8")
        shutil.copytree(ROOT / "js", SITE_WEB / "js", dirs_exist_ok=True)
        note += " + 站点 web/"
    print(note)


if __name__ == "__main__":
    main()
