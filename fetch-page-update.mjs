import { chromium } from 'playwright';
import { writeFileSync } from 'fs';

const url = process.argv[2];
const output = process.argv[3];

const browser = await chromium.launch();
const page = await browser.newPage();

try {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2000);
} catch (e) {
  console.log('Navigation timeout, using current content');
}

// 把所有懒加载图片的 data-src 替换到 src
await page.evaluate(() => {
  document.querySelectorAll('img[data-src]').forEach(img => {
    const dataSrc = img.getAttribute('data-src');
    if (dataSrc && !dataSrc.startsWith('data:')) {
      img.setAttribute('src', dataSrc);
    }
  });
  // 同样处理 data-original（部分站点用这个属性名）
  document.querySelectorAll('img[data-original]').forEach(img => {
    const dataSrc = img.getAttribute('data-original');
    if (dataSrc && !dataSrc.startsWith('data:')) {
      img.setAttribute('src', dataSrc);
    }
  });
});

const html = await page.content();
writeFileSync(output, html);
await browser.close();
console.log(`Saved: ${output}`);
