// Renders public/icon.svg to the PNG app icons with headless Chromium.
import { chromium } from 'playwright-core';
import { readFileSync } from 'fs';
const svg = readFileSync('public/icon.svg', 'utf8');
const b = await chromium.launch({ executablePath: process.env.CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium-1148/chrome-linux/chrome` });
const p = await b.newPage();
for (const size of [192, 512]) {
  await p.setViewportSize({ width: size, height: size });
  const pad = Math.round(size * 0.14);
  await p.setContent(`<body style="margin:0;background:#fff;display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px"><div style="width:${size - pad * 2}px;height:${size - pad * 2}px">${svg.replace('<svg ', '<svg width="100%" height="100%" ')}</div></body>`);
  await p.screenshot({ path: `public/icon-${size}.png` });
}
await b.close();
