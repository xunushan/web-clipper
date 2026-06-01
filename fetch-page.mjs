import { chromium } from 'playwright';
import { writeFileSync } from 'fs';

const url = process.argv[2];
const output = process.argv[3] || '/tmp/page.html';

async function fetchWithRetry(url, output, retries = 3) {
  const browser = await chromium.launch();
  const page = await browser.newPage();

  // 设置更长的超时和更全面的请求处理
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      // 设置视口
      await page.setViewportSize({ width: 1280, height: 800 });

      // 尝试 networkidle，如果失败用 load
      try {
        await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 });
      } catch (e) {
        // fallback 到 load
        await page.goto(url, { waitUntil: 'load', timeout: 45000 });
      }

      // 额外等待让 JS 渲染完成
      await page.waitForTimeout(3000);

      const html = await page.content();
      if (html && html.length > 500) {
        writeFileSync(output, html);
        await browser.close();
        console.log(`Saved: ${output} (${html.length} bytes)`);
        return;
      }
    } catch (e) {
      console.log(`Attempt ${attempt + 1} failed: ${e.message}`);
      if (attempt === retries - 1) {
        // 最后一次尝试，直接获取内容
        try {
          const html = await page.content();
          writeFileSync(output, html);
          console.log(`Saved (partial): ${output}`);
        } catch (e2) {
          console.error('Failed to get any content');
        }
      }
    }
  }

  await browser.close();
}

fetchWithRetry(url, output);
