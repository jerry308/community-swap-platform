/**
 * 图形渲染：自定义 SVG → PNG；Mermaid 源码 → SVG/PNG。
 * 依赖 puppeteer-core（用本机 Edge 渲染）与 mermaid。
 *
 * 用法：node tools/diagrams/render.mjs [--only custom|mermaid] [--scale 2]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import * as custom from './custom.mjs';
import * as mm from './mermaid-src.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '../../docs/diagrams');
const MERMAID_BUNDLE = path.resolve(__dirname, '../../../.tools/node_modules/mermaid/dist/mermaid.min.js');

const EDGE_CANDIDATES = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
];

const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : 'all';
const scale = Number(args.includes('--scale') ? args[args.indexOf('--scale') + 1] : 2);

const CUSTOM_FIGURES = [
  ['fig-2-1-product-structure', custom.productStructure],
  ['fig-2-2-gantt', custom.gantt],
  ['fig-3-1-business-usecase', custom.businessUseCase],
  ['fig-3-2-business-activity', custom.activityDiagram],
  ['fig-3-3-system-usecase', custom.systemUseCase],
  ['fig-4-1-architecture', custom.architecture],
];

const MERMAID_FIGURES = [
  ['fig-4-2-class', mm.classDiagram],
  ['fig-4-3-seq-publish', mm.seqPublish],
  ['fig-4-4-seq-exchange', mm.seqExchange],
  ['fig-4-5-seq-chain', mm.seqChain],
  ['fig-4-6-seq-match', mm.seqMatch],
  ['fig-4-7-seq-report', mm.seqReport],
  ['fig-4-8-er', mm.erDiagram],
];

/** 第 6 章的统计图：数据来自测试执行结果与缺陷跟踪表 */
const CHART_FIGURES = [
  ['fig-6-1-test-distribution', () => custom.testDistribution({
    modules: [
      { label: '文本与向量', value: 9 },
      { label: '匹配算法', value: 8 },
      { label: '意图解析', value: 7 },
      { label: '信用与合规', value: 8 },
      { label: '接口与权限', value: 18 },
      { label: '交换与交换环', value: 6 },
    ],
    defects: [
      { label: 'P0 严重', value: 3, color: '#c0392b' },
      { label: 'P1 主要', value: 8, color: '#d97706' },
      { label: 'P2 次要', value: 12, color: '#34926a' },
      { label: 'P3 提示', value: 7, color: '#8b9893' },
    ],
  })],
  ['fig-6-2-ai-metrics', () => custom.aiMetrics({
    aiRatio: [
      { label: '后端路由', value: 82 },
      { label: '领域算法', value: 55 },
      { label: '前端视图', value: 78 },
      { label: '测试用例', value: 85 },
      { label: '图表文档', value: 40 },
    ],
    rounds: [
      { label: '1 轮', value: 9 },
      { label: '2 轮', value: 7 },
      { label: '3 轮', value: 5 },
      { label: '4 轮', value: 3 },
    ],
  })],
];

function save(name, svgText) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, `${name}.svg`), svgText, 'utf8');
}

function findBrowser() {
  for (const candidate of EDGE_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error('未找到可用的 Chromium 内核浏览器（Edge / Chrome）');
}

const browser = await puppeteer.launch({
  executablePath: findBrowser(),
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--force-color-profile=srgb', '--font-render-hinting=none'],
});

const page = await browser.newPage();
await page.setViewport({ width: 1400, height: 1000, deviceScaleFactor: scale });

/** 把一段 SVG 包进页面，按真实尺寸截图为 PNG */
async function shoot(svgText, name) {
  const rootTag = /^<svg[^>]*>/.exec(svgText)?.[0] || '';
  const wm = /width="([\d.]+)"/.exec(rootTag);
  const hm = /height="([\d.]+)"/.exec(rootTag);
  const width = wm ? Math.ceil(Number(wm[1])) : 1200;
  const height = hm ? Math.ceil(Number(hm[1])) : 800;
  await page.setViewport({ width: width + 20, height: height + 20, deviceScaleFactor: scale });
  await page.setContent(`<html><head><meta charset="utf-8"><style>
    html,body{margin:0;padding:0;background:#fff;width:${width}px;height:${height}px;overflow:hidden}
    svg{display:block}
  </style></head><body>${svgText}</body></html>`, { waitUntil: 'load' });
  await new Promise((r) => setTimeout(r, 120));
  await page.screenshot({ path: path.join(OUT_DIR, `${name}.png`), clip: { x: 0, y: 0, width, height } });
  return { width, height };
}

const results = [];

if (only === 'all' || only === 'custom') {
  for (const [name, build] of CUSTOM_FIGURES) {
    const svgText = build();
    save(name, svgText);
    const size = await shoot(svgText, name);
    results.push({ name, kind: 'custom', ...size });
    console.log(`[custom] ${name}.png ${size.width}x${size.height}`);
  }
}

if (only === 'all' || only === 'mermaid') {
  await page.setViewport({ width: 1400, height: 1000, deviceScaleFactor: scale });
  await page.setContent('<html><head><meta charset="utf-8"></head><body><div id="host"></div></body></html>', { waitUntil: 'load' });
  await page.addScriptTag({ path: MERMAID_BUNDLE });
  const ready = await page.evaluate(() => typeof window.mermaid !== 'undefined');
  if (!ready) throw new Error('mermaid 加载失败');

  await page.evaluate(() => {
    window.mermaid.initialize({
      startOnLoad: false,
      theme: 'base',
      themeVariables: {
        fontFamily: "'Microsoft YaHei','PingFang SC','Segoe UI',sans-serif",
        fontSize: '14px',
        primaryColor: '#e6f5ee',
        primaryTextColor: '#1f2d28',
        primaryBorderColor: '#2f7d5b',
        secondaryColor: '#fdf3d7',
        tertiaryColor: '#f5f7f5',
        lineColor: '#7d8f88',
        textColor: '#1f2d28',
        actorBkg: '#e6f5ee',
        actorBorder: '#2f7d5b',
        actorTextColor: '#1f2d28',
        signalColor: '#4a5a54',
        signalTextColor: '#1f2d28',
        labelBoxBkgColor: '#e6f5ee',
        labelBoxBorderColor: '#2f7d5b',
        noteBkgColor: '#fdf3d7',
        noteBorderColor: '#b7791f',
      },
      sequence: { showSequenceNumbers: true, useMaxWidth: false, wrap: true },
      er: { useMaxWidth: false },
      class: { useMaxWidth: false },
    });
  });

  for (const [name, code] of MERMAID_FIGURES) {
    const svgText = await page.evaluate(async (source) => {
      const id = `mm-${Math.random().toString(36).slice(2)}`;
      const { svg } = await window.mermaid.render(id, source);
      const parser = new DOMParser();
      const doc = parser.parseFromString(svg, 'image/svg+xml');
      const node = doc.documentElement;
      // mermaid 默认 width=100%，改为按 viewBox 的真实像素尺寸输出，便于按比例截图
      const vb = (node.getAttribute('viewBox') || '0 0 1200 800').split(/\s+/).map(Number);
      node.setAttribute('width', String(Math.ceil(vb[2])));
      node.setAttribute('height', String(Math.ceil(vb[3])));
      node.style.maxWidth = 'none';
      node.style.background = '#ffffff';
      return new XMLSerializer().serializeToString(node);
    }, code);

    const normalized = svgText;
    save(name, normalized);
    const size = await shoot(normalized, name);
    results.push({ name, kind: 'mermaid', ...size });
    console.log(`[mermaid] ${name}.png ${size.width}x${size.height}`);
  }
}

if (only === 'all' || only === 'charts') {
  for (const [name, build] of CHART_FIGURES) {
    const svgText = build();
    save(name, svgText);
    const size = await shoot(svgText, name);
    results.push({ name, kind: 'chart', ...size });
    console.log(`[chart] ${name}.png ${size.width}x${size.height}`);
  }
}

fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(results, null, 2), 'utf8');
await browser.close();
console.log(`\n完成 ${results.length} 张图，输出目录：${OUT_DIR}`);
