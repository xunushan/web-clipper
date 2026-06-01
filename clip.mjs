/**
 * clip.mjs - 网页转 Obsidian Markdown 工具
 *
 * 依赖安装：
 *   cd ~ && npm install linkedom defuddle turndown
 *
 * 使用方式：
 *   node clip.mjs <url> <html文件> [模板文件] [输出文件]
 *
 * 示例：
 *   node clip.mjs https://example.com /tmp/page.html ~/template.json /tmp/out.md
 */

import { parseHTML } from '/Users/isuntaiyang/node_modules/linkedom/esm/index.js';
import Defuddle from '/Users/isuntaiyang/node_modules/defuddle/dist/index.js';
import TurndownService from '/Users/isuntaiyang/node_modules/turndown/lib/turndown.cjs.js';
import { readFileSync, writeFileSync } from 'fs';
import { URL } from 'url';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { MathMLToLaTeX } = require('/Users/isuntaiyang/node_modules/mathml-to-latex');

// ---------------------------------------------------------------------------
// 参数解析
// ---------------------------------------------------------------------------

const url          = process.argv[2];
const htmlPath     = process.argv[3] || '/tmp/page.html';
const templateArg   = process.argv[4]; // 可选：模板文件夹路径或文件路径
const outputPath   = process.argv[5] || '/tmp/clipped.md';

// ---------------------------------------------------------------------------
// 模板匹配（参考 obsidian-clipper）
// ---------------------------------------------------------------------------

const DEFAULT_TEMPLATE = '/Users/isuntaiyang/tools/web-cliper/default-template.json';

/**
 * 匹配 URL 和 trigger pattern
 * 支持：
 *   - URL 前缀匹配：url.startsWith(pattern)
 *   - 正则匹配：/regex/
 *   - schema 匹配：schema:@Type.key=value（暂不支持）
 */
function matchTriggerPattern(pattern, url) {
  // 正则匹配：/regex/
  if (pattern.startsWith('/') && pattern.endsWith('/')) {
    try {
      return new RegExp(pattern.slice(1, -1)).test(url);
    } catch {
      return false;
    }
  }
  // URL 前缀匹配
  return url.startsWith(pattern);
}

/**
 * 扫描文件夹中的模板，匹配 URL
 */
function findMatchingTemplate(templatesDir, url) {
  try {
    const files = require('fs').readdirSync(templatesDir);
    const jsonFiles = files.filter(f => f.endsWith('.json'));

    for (const file of jsonFiles) {
      try {
        const template = JSON.parse(require('fs').readFileSync(`${templatesDir}/${file}`, 'utf-8'));

        if (!template.triggers?.length) continue;

        for (const trigger of template.triggers) {
          // 跳过 schema: 触发器（需要 schema 数据）
          if (trigger.startsWith('schema:')) continue;

          if (matchTriggerPattern(trigger, url)) {
            console.log(`Matched template: ${file} (trigger: ${trigger})`);
            return `${templatesDir}/${file}`;
          }
        }
      } catch (e) {
        // 跳过无效的模板文件
      }
    }
  } catch (e) {
    // 目录不存在
  }

  console.log('Using default template');
  return DEFAULT_TEMPLATE;
}

/**
 * 解析模板参数：
 *   - undefined/空：使用默认模板
 *   - 文件路径（.json）：直接使用
 *   - 文件夹路径：扫描并匹配
 */
let templatePath;
if (!templateArg) {
  templatePath = DEFAULT_TEMPLATE;
  console.log('Using default template');
} else {
  try {
    const stat = require('fs').statSync(templateArg);
    if (stat.isDirectory()) {
      templatePath = findMatchingTemplate(templateArg, url);
    } else {
      templatePath = templateArg;
    }
  } catch {
    // 路径无效，当作文件处理
    templatePath = templateArg;
  }
}

if (!url) {
  console.error('Usage: node clip.mjs <url> [html_file] [template_file] [output_file]');
  process.exit(1);
}

// ---------------------------------------------------------------------------
// 解析 HTML → 提取内容
// ---------------------------------------------------------------------------

const html = readFileSync(htmlPath, 'utf-8');

// ---------------------------------------------------------------------------
// 预处理 HTML：提取 data-src 到 src，避免 Defuddle 丢失图片 URL
// ---------------------------------------------------------------------------

function preprocessHtml(htmlStr) {
  // 微信图片格式：<img ... data-src="URL" ... src="data:image/svg..." ...>
  // 处理方法：找到 src="data:image/svg" 的 img 标签，将 data-src 的值设为 src
  htmlStr = htmlStr.replace(
    /<img([^>]*?)src="data:image\/svg[^"]*"([^>]*?)>/gi,
    (match, before, after) => {
      const dataSrcMatch = before.match(/data-src="([^"]*)"/) || after.match(/data-src="([^"]*)"/);
      const realSrc = dataSrcMatch ? dataSrcMatch[1] : '';
      const cleanBefore = before.replace(/src="data:image\/svg[^"]*"/, '');
      return `<img${cleanBefore}src="${realSrc}"${after}>`;
    }
  );

  return htmlStr;
}

const processedHtml = preprocessHtml(html);
const { document } = parseHTML(processedHtml);
const result = new Defuddle(document, { url }).parse();

// ---------------------------------------------------------------------------
// HTML → Markdown 转换器
// ---------------------------------------------------------------------------

const td = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
  bulletListMarker: '-',
});

// 保留 math 元素，交给自定义 math 规则处理
// @ts-ignore
td.keep(['iframe', 'video', 'audio', 'sup', 'sub', 'svg', 'math']);

// ── 数学公式规则：支持 Wikipedia data-latex 和 HuggingFace MathML ────────────
td.addRule('math', {
  filter: (node) => {
    if (!node.nodeName) return false;
    const name = node.nodeName.toLowerCase();
    if (name === 'math') return true;
    // mwe-math fallback images (Wikipedia)
    if (node.classList?.contains('mwe-math-element') ||
        node.classList?.contains('mwe-math-fallback-image-inline') ||
        node.classList?.contains('mwe-math-fallback-image-display')) {
      return true;
    }
    return false;
  },
  replacement: (content, node) => {
    if (!node.getAttribute) return content;

    let latex = '';
    let display = node.getAttribute('display');

    // 1. 优先使用 data-latex 属性（Wikipedia/HuggingFace）
    latex = node.getAttribute('data-latex') || '';
    if (latex && latex.trim()) {
      // 只有 display="block" 才用 $$...$$ 块级格式
      if (display === 'block') {
        return '\n\n$$\n' + latex.trim() + '\n$$\n\n';
      }
      return '$' + latex.trim() + '$';
    }

    // 2. 使用 alttext 属性
    latex = node.getAttribute('alttext') || '';
    if (latex && latex.trim()) {
      if (display === 'block') {
        return '\n\n$$\n' + latex.trim() + '\n$$\n\n';
      }
      return '$' + latex.trim() + '$';
    }

    // 3. 使用 MathMLToLaTeX 转换 MathML（HuggingFace）
    try {
      const innerHTML = node.innerHTML || '';
      if (innerHTML) {
        latex = MathMLToLaTeX.convert('<math>' + innerHTML + '</math>');
        if (latex && latex.trim()) {
          if (display === 'block') {
            return '\n\n$$\n' + latex.trim() + '\n$$\n\n';
          }
          return '$' + latex.trim() + '$';
        }
      }
    } catch (e) {
      // 转换失败
    }

    return content;
  }
});

// ── 图片处理：优先使用 data-src ─────────────────────────────────────────────
td.addRule('image', {
  filter: (node) => node.nodeName === 'img',
  replacement: (content, node) => {
    const src = node.getAttribute?.('data-src') || node.getAttribute?.('src') || '';
    const alt = node.getAttribute?.('alt') || '';

    if (src.startsWith('data:image/svg') || !src || src === '') {
      return '';
    }

    return `![${alt}](${src})`;
  }
});

// ── 代码块：保留内容防转义 ───────────────────────────────────────────────────
td.addRule('pre', {
  filter: 'pre',
  replacement: (content, node) => {
    const code = node.querySelector && node.querySelector('code');
    const lang = code?.className?.replace(/.*language-(\S+).*/, '$1') || '';
    const text = code?.textContent || node.textContent || content;
    return `\n\`\`\`${lang}\n${text}\n\`\`\`\n`;
  }
});

// ── katex-html/katex-mathml 层隐藏（避免重复文本） ──────────────────────────
td.addRule('katexHtml', {
  filter: (node) =>
    node.nodeName?.toLowerCase() === 'span' &&
    node.classList?.contains('katex-html') &&
    node.getAttribute?.('aria-hidden') === 'true',
  replacement: () => ''
});

td.addRule('katexMathml', {
  filter: (node) => node.nodeName?.toLowerCase() === 'span' && node.classList?.contains('katex-mathml'),
  replacement: () => ''
});

const markdown = td.turndown(result.content || '');

// ---------------------------------------------------------------------------
// 模板变量系统
// ---------------------------------------------------------------------------

const today = new Date().toISOString().slice(0, 10);
const hostname = (() => { try { return new URL(url).hostname; } catch { return ''; } })();

const baseVars = {
  '{{title}}':       result.title        || '',
  '{{url}}':         url,
  '{{author}}':      result.author       || '',
  '{{published}}':   result.published    || '',
  '{{description}}': result.description  || '',
  '{{site}}':        result.site         || hostname,
  '{{domain}}':      hostname,
  '{{content}}':     markdown,
  '{{contentHtml}}': result.content      || '',
  '{{date}}':        today,
  '{{favicon}}':     result.favicon      || '',
  '{{image}}':       result.image        || '',
  '{{wordCount}}':   String(result.wordCount || 0),
  '{{language}}':    result.language     || '',
};

// ── {{selector:CSS}} 和 {{selectorHtml:CSS}} ───────────────────────────────
function resolveSelectors(str) {
  str = str.replace(/\{\{selectorHtml:([^}]+)\}\}/g, (_, selector) => {
    try {
      const el = document.querySelector(selector.trim());
      return el?.innerHTML?.trim() || '';
    } catch { return ''; }
  });

  str = str.replace(/\{\{selector:([^}]+)\}\}/g, (_, selector) => {
    try {
      const el = document.querySelector(selector.trim());
      return el?.textContent?.trim() || '';
    } catch { return ''; }
  });

  return str;
}

// ── {{schema:key}} 和 {{schema:@Type:key}} ─────────────────────────────────
function resolveSchema(str, schemaOrgData) {
  if (!schemaOrgData) return str;

  return str.replace(/\{\{schema:([^}]+)\}\}/g, (_, key) => {
    try {
      const parts = key.split(':');
      if (parts.length === 2 && parts[0].startsWith('@')) {
        const type = parts[0].slice(1);
        const prop = parts[1];
        const schemas = Array.isArray(schemaOrgData) ? schemaOrgData : [schemaOrgData];
        const item = schemas.find(i => i?.['@type'] === type);
        const val = item?.[prop];
        if (Array.isArray(val)) return val.join(', ');
        return val != null ? String(val) : '';
      }
      const schemas = Array.isArray(schemaOrgData) ? schemaOrgData : [schemaOrgData];
      const val = schemas[0]?.[key];
      if (Array.isArray(val)) return val.join(', ');
      return val != null ? String(val) : '';
    } catch { return ''; }
  });
}

// ── 过滤器系统：{{var|filter1|filter2:arg}} ─────────────────────────────────
function applySingleFilter(value, filterName, filterArg) {
  // If value is not a string (e.g., undefined or array), convert to string for processing
  const strValue = typeof value === 'string' ? value : String(value ?? '');

  switch (filterName) {
    case 'wikilink':
      return `[[${strValue}]]`;

    case 'replace': {
      // replace:"pattern","replacement"
      const parts = filterArg.split(',');
      if (parts.length >= 2) {
        const [pattern, replacement] = parts;
        try {
          const regex = new RegExp(pattern, 'g');
          return strValue.replace(regex, replacement);
        } catch {
          return strValue.split(pattern).join(replacement);
        }
      }
      return strValue;
    }

    case 'date': {
      // date:"format" - 简单日期格式化
      const d = new Date(strValue);
      if (!isNaN(d.getTime())) {
        return d.toISOString().slice(0, 10);
      }
      return strValue;
    }

    case 'split': {
      // split:"separator" - 返回数组
      // filterArg 格式为 "separator"，可能包含转义字符如 \" 和 \"
      let separator = filterArg;
      // 去掉两端的引号，可能是 "..." 或 \"...\" 或 \"...\"
      if (separator.startsWith('"') && separator.endsWith('"')) {
        separator = separator.slice(1, -1);
      } else if (separator.startsWith('\\"') && separator.endsWith('\\"')) {
        separator = separator.slice(2, -2);
      }
      if (!separator) separator = ',';

      // 如果输入是数组，对其每个元素分别 split 再合并
      if (Array.isArray(value)) {
        return value.flatMap(item => String(item).split(separator));
      }
      return String(value).split(separator);
    }

    case 'slice': {
      // slice:start,end - 对数组切片
      // 如果输入不是数组，说明是字符串（如 "2006.11239"），直接返回该字符串
      // 不需要切片（因为单个元素没法切）
      if (!Array.isArray(value)) {
        return String(value);
      }
      const [startStr, endStr] = filterArg.split(',');
      const start = parseInt(startStr, 10);
      const end = endStr !== undefined ? parseInt(endStr, 10) : undefined;
      const result = value.slice(start, end);
      // 如果结果是单个元素且是字符串，直接返回字符串
      if (result.length === 1 && typeof result[0] === 'string') {
        return result[0];
      }
      // 否则返回数组
      return result;
    }

    case 'join': {
      // join:"separator" - 合并数组
      if (Array.isArray(value)) {
        return value.join(filterArg || '');
      }
      // 如果不是数组，直接返回
      return strValue;
    }

    case 'trim':
      return strValue.trim();

    case 'lower':
      return strValue.toLowerCase();

    case 'upper':
      return strValue.toUpperCase();

    default:
      return strValue;
  }
}

function applyFilters(value, filtersStr) {
  if (!filtersStr) return value;

  const filters = filtersStr.split('|').map(f => f.trim());
  let result = value;

  for (const filter of filters) {
    const colonIdx = filter.indexOf(':');
    if (colonIdx === -1) {
      result = applySingleFilter(result, filter, '');
    } else {
      const filterName = filter.slice(0, colonIdx);
      const filterArg = filter.slice(colonIdx + 1);
      result = applySingleFilter(result, filterName, filterArg);
    }
  }

  return result;
}

// ── 解析并替换所有带过滤器的变量 ───────────────────────────────────────────
function resolveAllVariables(str, allVars) {
  return str.replace(/\{\{[^}]+\}\}/g, (match) => {
    // 解析变量名和过滤器
    const inner = match.slice(2, -2); // 去掉 {{ 和 }}
    const pipeIdx = inner.indexOf('|');

    if (pipeIdx === -1) {
      // 没有过滤器
      return allVars[match] || match;
    }

    // 有过滤器
    const varName = '{{' + inner.slice(0, pipeIdx) + '}}';
    const filtersStr = inner.slice(pipeIdx + 1);
    const value = allVars[varName] || '';
    return applyFilters(value, filtersStr);
  });
}

// ── 基础变量替换 ─────────────────────────────────────────────────────────────
function applyBaseVars(str) {
  // Use split+join instead of replaceAll to avoid JS bug with $$ in replacement
  return Object.entries(baseVars).reduce((s, [k, v]) => s.split(k).join(v), str);
}

// ── 完整变量替换流程 ─────────────────────────────────────────────────────────
function applyAllVars(str) {
  str = resolveSelectors(str);
  str = resolveSchema(str, result.schemaOrgData);
  str = resolveAllVariables(str, baseVars);
  str = applyBaseVars(str);
  return str;
}

// ---------------------------------------------------------------------------
// 读取模板 & 渲染
// ---------------------------------------------------------------------------

const template = JSON.parse(readFileSync(templatePath, 'utf-8'));

// 生成 frontmatter
let frontmatter = '';
if (template.properties?.length) {
  const lines = template.properties.map(p => {
    let val = applyAllVars(p.value || '');
    const type = p.type || 'text';

    if (type === 'multitext') {
      if (val.includes(',')) {
        const items = val.split(',').map(v => `  - ${v.trim()}`).join('\n');
        return `${p.name}:\n${items}`;
      }
      return `${p.name}:\n  - ${val}`;
    }
    if (type === 'number') {
      return `${p.name}: ${parseFloat(val) || 0}`;
    }
    if (type === 'checkbox') {
      return `${p.name}: ${val === 'true' || val === '1'}`;
    }
    if (type === 'date') {
      return `${p.name}: "${val}"`;
    }
    return `${p.name}: "${val.replace(/"/g, '\\"')}"`;
  });
  frontmatter = `---\n${lines.join('\n')}\n---\n\n`;
}

// 生成笔记名和正文
const noteName    = applyAllVars(template.noteNameFormat    || '{{title}}');
const body        = applyAllVars(template.noteContentFormat || '{{content}}');
const fullContent = frontmatter + body;

// ---------------------------------------------------------------------------
// 输出
// ---------------------------------------------------------------------------

writeFileSync(outputPath, fullContent, 'utf-8');
console.log(`Title:   ${noteName}`);
console.log(`Output:  ${outputPath}`);
console.log(`Length:  ${fullContent.length} chars`);