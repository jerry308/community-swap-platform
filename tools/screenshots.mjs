/**
 * 运行截图脚本：用本机 Edge 打开本地服务，登录演示账号后逐页截图。
 * 用法：node tools/screenshots.mjs [--base http://127.0.0.1:3000]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, '../docs/screenshots');
fs.mkdirSync(OUT, { recursive: true });

const args = process.argv.slice(2);
const base = args.includes('--base') ? args[args.indexOf('--base') + 1] : 'http://127.0.0.1:3000';

const EDGE = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].find((p) => fs.existsSync(p));

async function login(username, password = '123456') {
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`login failed: ${JSON.stringify(json)}`);
  return json.data.token;
}

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--no-sandbox', '--force-color-profile=srgb', '--font-render-hinting=none', '--lang=zh-CN'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 980, deviceScaleFactor: 2 });

await page.goto(`${base}/`, { waitUntil: 'networkidle2' });

async function useToken(token) {
  await page.evaluate((t) => localStorage.setItem('linlihuan_token', t), token);
}

async function shot(name, { hash, waitFor, full = false, action } = {}) {
  if (hash) {
    await page.goto(`${base}/#${hash}`, { waitUntil: 'networkidle2' });
    await page.reload({ waitUntil: 'networkidle2' });
  }
  if (waitFor) await page.waitForSelector(waitFor, { timeout: 8000 }).catch(() => {});
  if (action) await action(page);
  await new Promise((r) => setTimeout(r, 700));
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: full });
  console.log(`[shot] ${name}.png`);
}

const userToken = await login('taixin');
await useToken(userToken);

await shot('shot-01-home', { hash: '/', waitFor: '.item-card' });
await shot('shot-02-nl-search', {
  action: async (p) => {
    await p.type('#nl-q', '我想用山地车换一个护眼台灯', { delay: 15 });
    await p.click('.nl-form button');
    await p.waitForFunction(() => document.querySelector('#ai-panel')?.textContent?.includes('AI 理解'), { timeout: 8000 }).catch(() => {});
  },
});
await shot('shot-03-item-detail', { hash: '/item/2', waitFor: '.detail-grid' });
await shot('shot-04-publish', {
  hash: '/publish',
  waitFor: '#f-title',
  action: async (p) => {
    await p.type('#f-title', '小米护眼台灯 九成新', { delay: 12 });
    await p.type('#f-desc', '买给孩子写作业用的，无频闪可调色温，附原装电源。', { delay: 4 });
    await p.type('#f-expected', '想换一辆通勤自行车，或者儿童滑板车', { delay: 4 });
    await new Promise((r) => setTimeout(r, 1200));
  },
});
await shot('shot-05-match', { hash: '/match/2', waitFor: '.match-item' });
await shot('shot-06-chain', {
  action: async (p) => {
    await p.evaluate(() => [...document.querySelectorAll('[data-pane="chain"]')].forEach((b) => b.click()));
    await p.waitForSelector('.chain-flow', { timeout: 8000 }).catch(() => {});
  },
});
await shot('shot-07-exchanges', { hash: '/exchanges', waitFor: '.exchange-row' });
await shot('shot-08-messages', { hash: '/messages', waitFor: '.conv' });
await shot('shot-09-profile', { hash: '/me', waitFor: '.profile-head' });

const adminToken = await login('admin');
await useToken(adminToken);
await shot('shot-10-admin', { hash: '/admin', waitFor: '.stat-grid' });

await browser.close();
console.log(`\n截图输出目录：${OUT}`);


