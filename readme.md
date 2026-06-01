# web-clipper

基于 [obsidian-web-clipper](https://github.com/obsidianmd/obsidian-clipper) 改造的网页转 Markdown 工具，支持**脚本自动化运行**，无需浏览器扩展。

## 核心特性

- **无需浏览器即可自动化运行**：通过 playwright 预渲染获取 HTML，或直接处理已有 HTML 文件
- **支持模板系统**：可使用官方/社区模板，支持 YouTube、IMDB、arXiv 等结构化网站
- **完整的变量支持**：title、url、author、content 等常用变量，以及 CSS 选择器、Schema.org 等高级变量

## 快速开始

### 安装依赖

```bash
npm install linkedom defuddle turndown playwright
npx playwright install chromium
```

### 抓取网页

```bash
# Step 1：抓取网页 HTML（使用 Playwright 预渲染）
node fetch-page.mjs https://example.com /tmp/page.html

# Step 2：解析转 Markdown
node clip.mjs https://example.com /tmp/page.html templates/default.json /tmp/clipped.md
```

### 直接处理已有 HTML

```bash
node clip.mjs https://example.com /path/to/page.html templates/default.json /tmp/clipped.md
```

### 使用模板

```bash
# 官方模板（YouTube、IMDB、arXiv 等）
git clone https://github.com/kepano/clipper-templates

# 社区模板（GitHub、Reddit、Medium 等）
git clone https://github.com/obsidian-community/web-clipper-templates

# 使用模板抓取
node clip.mjs https://www.youtube.com/watch?v=xxx /tmp/page.html templates/youtube.json /tmp/clipped.md
```

## 模板变量参考

| 变量 | 说明 |
|------|------|
| `{{title}}` | 页面标题 |
| `{{url}}` | 页面 URL |
| `{{author}}` | 作者 |
| `{{published}}` | 发布日期 |
| `{{description}}` | 页面描述 |
| `{{site}}` / `{{domain}}` | 站点名称 / 域名 |
| `{{content}}` | 正文 Markdown |
| `{{contentHtml}}` | 正文原始 HTML |
| `{{date}}` | 今天日期（YYYY-MM-DD）|
| `{{image}}` | 封面图 URL |
| `{{wordCount}}` | 字数 |
| `{{selector:CSS}}` | 从 HTML 抓取指定元素的文本 |
| `{{selectorHtml:CSS}}` | 从 HTML 抓取指定元素的 innerHTML |
| `{{schema:key}}` | Schema.org 结构化数据字段 |
| `{{schema:@Type:key}}` | 指定类型的 Schema.org 字段（如 `@Movie:name`）|

## 文件说明

- `fetch-page.mjs` - Playwright 抓取脚本，将网页转为 HTML
- `clip.mjs` - 核心解析脚本，将 HTML 转 Markdown
- `clipper-templates/` - 官方模板
- `community-templates/` - 社区模板
- `default-template.json` - 默认模板

## 与 obsidian-web-clipper 的区别

本项目从 obsidian-web-clipper 改造而来，主要区别：

1. **CLI 优先**：原生 CLI 设计，专注于命令行自动化场景
2. **无需浏览器扩展**：直接通过 fetch-page 脚本或管道传递 HTML
3. **开箱即用**：所有依赖本地化，适合集成到其他工具