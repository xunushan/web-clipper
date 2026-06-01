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

## 其它方案：使用 obsidian-clipper 官方 CLI（需修复 bug 后构建）

obsidian-clipper 目前**未发布到 npm**，需要从 GitHub 源码构建。CLI v1.6.3 内部存在一个 bug 导致内容提取为空，需修复后构建。

### 1. 克隆与构建

```bash
git clone https://github.com/obsidianmd/obsidian-clipper.git
cd obsidian-clipper
npm install
```

### 2. 修复 Bug

v1.6.3 的 `src/api.ts` 和 `src/cli.ts` 中存在同一个 bug：将 `doc.documentElement` 传给 Defuddle，而 linkedom 的 `doc.documentElement` 始终非 null，导致始终走错误分支，内容提取为空。正确做法是直接传 `doc`。

```bash
# 修复 src/api.ts
sed -i '' 's/const documentElement = doc\.documentElement || doc;/const documentElement = doc;/' src/api.ts

# 修复 src/cli.ts
sed -i '' 's/(parsedDocument\.documentElement || parsedDocument) as unknown as Document/parsedDocument as unknown as Document/' src/cli.ts

# 验证修复
grep -n "documentElement" src/api.ts src/cli.ts
```

### 3. 构建 CLI

```bash
npm run build:cli   # 生成 dist/cli.cjs
npm link            # 注册为全局命令 obsidian-clipper
```

### 4. 完整使用流程

```bash
# Step 1：抓取网页 HTML（用 Playwright）
node fetch-page.mjs https://example.com /tmp/page.html

# Step 2：解析转 Markdown
obsidian-clipper https://example.com \
  --html /tmp/page.html \
  -t default-template.json \
  -o /tmp/clipped.md

# 或直接发送到 Obsidian vault
obsidian-clipper https://example.com \
  --html /tmp/page.html \
  -t default-template.json \
  --vault "My Vault" \
  --open
```

CLI 参数说明：

| 参数 | 说明 |
|------|------|
| `-t, --template` | 模板 JSON 文件或目录（必填） |
| `-o, --output` | 输出 .md 文件路径 |
| `--html` | 从本地 HTML 文件读取，用 `-` 表示 stdin |
| `--vault` | Obsidian vault 名称 |
| `--open` | 直接发送给 Obsidian 打开 |

## Skill 打包方案（可选）

将上述方案打包为独立 skill，做到开箱即用、依赖本地化。

### 设计目标

- 所有依赖安装在 skill 目录下，不污染全局环境
- fetch 和 clip 通过管道传递，不落盘中间 HTML 文件
- 首次运行自动检测并安装依赖

### 目录结构

```
clip-skill/
├── SKILL.md                 # skill 描述与使用说明
├── setup.sh                 # 首次安装依赖（linkedom + playwright）
├── clip.sh                  # 主入口，自动检测依赖，串联 fetch | cli
├── fetch.mjs                # Playwright 抓页面 → stdout
├── cli.cjs                  # 修复 bug 后构建的 obsidian-clipper CLI
└── templates/
    └── default.json
```

### 依赖策略

`cli.cjs` 是 obsidian-clipper 构建产物，`defuddle` 和 `turndown` 已打包其中。外部只需要：

| 依赖 | 原因 |
|---|---|
| `linkedom` | cli.cjs 运行时动态 require，无法内联打包 |
| `playwright` + Chromium | 浏览器抓取，体积太大不内联 |

`setup.sh` 用 `npm install --prefix "$SKILL_DIR"` 安装到本地，`clip.sh` 通过 `NODE_PATH` 环境变量让 `cli.cjs` 找到本地的 `linkedom`。

### 管道流程

```
clip.sh <url> <output>
    │
    ├── node fetch.mjs <url>          # stdout → HTML
    │       │
    └── node cli.cjs <url>            # stdin ← HTML
            --html -
            -t <template>
            -o <output>
```

### 使用

```bash
# 首次安装
chmod +x setup.sh clip.sh && ./setup.sh

# 抓取网页
./clip.sh https://example.com ~/notes/article.md

# 使用专用模板（YouTube、IMDB 等）
./clip.sh https://www.youtube.com/watch?v=xxx ~/notes/video.md ~/clipper-templates/youtube.json
```