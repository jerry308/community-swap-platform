/**
 * 报告构建：把 docs/src/*.md 组装成《项目实践报告》Markdown，并转换为 Word 文档。
 *
 * 用法：
 *   node tools/report/build.mjs            # 生成 docs/项目实践报告.md 与 项目实践报告.docx
 *   node tools/report/build.mjs --md-only  # 只生成 Markdown
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(__dirname, '../../docs/src');
const DOCS = path.resolve(__dirname, '../../docs');
const OUT_MD = path.join(DOCS, '项目实践报告.md');
const OUT_DOCX = path.join(DOCS, '项目实践报告.docx');

const CHAPTERS = [
  '00-cover.md',
  '01-系统概述.md',
  '02-产品分析.md',
  '03-需求分析.md',
  '04-系统设计.md',
  '05-系统实现.md',
  '06-系统测试.md',
  '07-总结与展望.md',
  '08-附录.md',
];

export function assembleMarkdown() {
  const parts = CHAPTERS
    .filter((name) => fs.existsSync(path.join(SRC, name)))
    .map((name) => fs.readFileSync(path.join(SRC, name), 'utf8').trim());
  const md = `${parts.join('\n\n')}\n`;
  fs.writeFileSync(OUT_MD, md, 'utf8');
  return md;
}

/* ------------------------------------------------------------------ 图片尺寸 */
function pngSize(file) {
  const buf = fs.readFileSync(file);
  if (buf.length < 24) return { width: 1200, height: 800 };
  // PNG: 8 字节签名 + 4 字节长度 + 4 字节类型 + IHDR
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/* ------------------------------------------------------------ 行内富文本解析 */
function inlineRuns(text, base = {}) {
  const runs = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) runs.push({ text: text.slice(lastIndex, match.index), ...base });
    const token = match[0];
    if (token.startsWith('**')) {
      // 粗体内允许嵌套行内代码
      const inner = token.slice(2, -2);
      for (const piece of inner.split(/(`[^`]+`)/)) {
        if (!piece) continue;
        if (piece.startsWith('`')) runs.push({ text: piece.slice(1, -1), bold: true, font: 'Consolas', ...base });
        else runs.push({ text: piece, bold: true, ...base });
      }
    }
    else if (token.startsWith('`')) runs.push({ text: token.slice(1, -1), font: 'Consolas', ...base });
    else runs.push({ text: token.slice(1, -1), italics: true, ...base });
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < text.length) runs.push({ text: text.slice(lastIndex), ...base });
  return runs.filter((r) => r.text !== '');
}

let TextRunCtor = null;

function makeTextRuns(inline, { bold = false, size = 21, italics = false, color = '1F2D28' } = {}) {
  return inline.map((r) => new TextRunCtor({
    text: r.text,
    bold: r.bold || bold,
    italics: r.italics || italics,
    size: r.size || size,
    font: r.font ? r.font : undefined,
    color,
  }));
}

/* --------------------------------------------------------------- Markdown → docx */
export async function buildDocx(mdPath = OUT_MD) {
  const {
    Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, ImageRun,
    Table, TableRow, TableCell, WidthType, BorderStyle, ShadingType, PageBreak,
    Footer, PageNumber, NumberFormat,
  } = await import('docx');

  TextRunCtor = TextRun;
  const md = fs.readFileSync(mdPath, 'utf8');
  const lines = md.split(/\r?\n/);

  const children = [];
  let i = 0;

  const bodyFont = { ascii: 'Times New Roman', eastAsia: '宋体' };

  const p = (text, opts = {}) => new Paragraph({
    alignment: opts.alignment || AlignmentType.JUSTIFIED,
    spacing: { line: opts.line || 360, before: opts.before || 0, after: opts.after || 120 },
    indent: opts.indent,
    border: opts.border,
    shading: opts.shading,
    children: makeTextRuns(inlineRuns(text), opts.run || {}),
  });

  /* --- 封面：第一段到第一个 ---  */
  const coverEnd = lines.indexOf('---');
  const coverLines = lines.slice(0, coverEnd === -1 ? 12 : coverEnd).filter((l) => l.trim());
  for (const line of coverLines) {
    const isTitle = line.includes('《高级软件工程》');
    const isSubtitle = line.trim() === '项目实践报告';
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: isTitle ? 1800 : 200, after: isTitle ? 260 : 180, line: 400 },
      children: [new TextRun({
        text: line,
        bold: isTitle || isSubtitle,
        size: isTitle ? 52 : isSubtitle ? 44 : 28,
        font: { ascii: 'Times New Roman', eastAsia: '黑体' },
      })],
    }));
  }
  children.push(new Paragraph({ children: [new PageBreak()] }));
  i = coverEnd === -1 ? 12 : coverEnd + 1;

  let tableBuffer = [];
  let codeBuffer = null;

  const flushTable = () => {
    if (!tableBuffer.length) return;
    const rows = tableBuffer
      .filter((row) => !/^\|[\s:|-]+\|$/.test(row.trim()))
      .map((row) => row.trim().slice(1, -1).split('|').map((c) => c.trim()));
    tableBuffer = [];
    if (!rows.length) return;

    const header = rows[0];
    const body = rows.slice(1);
    const colCount = header.length;

    const cellParas = (text, { bold = false, size = 18 } = {}) => String(text)
      .split('<br>')
      .map((seg, index) => new Paragraph({
        alignment: AlignmentType.LEFT,
        spacing: { line: 300, before: index === 0 ? 40 : 0, after: 40 },
        children: makeTextRuns(inlineRuns(seg.replace(/\n/g, ' ')), { bold, size }),
      }));

    const buildRow = (cells, isHeader) => new TableRow({
      tableHeader: isHeader,
      children: cells.map((cell) => new TableCell({
        width: { size: Math.floor(100 / colCount), type: WidthType.PERCENTAGE },
        margins: { top: 60, bottom: 60, left: 100, right: 100 },
        shading: isHeader ? { fill: 'EAF3EE', type: ShadingType.CLEAR, color: 'auto' } : undefined,
        children: cellParas(cell, { bold: isHeader }),
      })),
    });

    children.push(new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: { style: BorderStyle.SINGLE, size: 4, color: 'B7C7BF' },
        bottom: { style: BorderStyle.SINGLE, size: 4, color: 'B7C7BF' },
        left: { style: BorderStyle.SINGLE, size: 4, color: 'B7C7BF' },
        right: { style: BorderStyle.SINGLE, size: 4, color: 'B7C7BF' },
        insideHorizontal: { style: BorderStyle.SINGLE, size: 2, color: 'D5E0DA' },
        insideVertical: { style: BorderStyle.SINGLE, size: 2, color: 'D5E0DA' },
      },
      rows: [buildRow(header, true), ...body.map((r) => buildRow(r, false))],
    }));
    // 表后留白
    children.push(new Paragraph({ spacing: { after: 160 }, children: [] }));
  };

  for (; i < lines.length; i += 1) {
    let line = lines[i];

    // 代码块
    if (line.trim().startsWith('```')) {
      if (codeBuffer === null) { codeBuffer = []; continue; }
      const code = codeBuffer.join('\n');
      codeBuffer = null;
      for (const codeLine of code.split('\n')) {
        children.push(new Paragraph({
          spacing: { line: 260, before: 0, after: 0 },
          shading: { fill: 'F4F6F5', type: ShadingType.CLEAR, color: 'auto' },
          indent: { left: 240 },
          children: [new TextRun({ text: codeLine || ' ', font: 'Consolas', size: 17, color: '2B3B35' })],
        }));
      }
      children.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
      continue;
    }
    if (codeBuffer !== null) { codeBuffer.push(line); continue; }

    // 表格
    if (line.trim().startsWith('|')) { tableBuffer.push(line); continue; }
    if (tableBuffer.length) { flushTable(); }

    if (!line.trim()) continue;

    // 图片 + 图注
    const img = /^!\[(.*?)\]\((.*?)\)\s*$/.exec(line.trim());
    if (img) {
      const [, caption, src] = img;
      const file = path.resolve(path.dirname(mdPath), src);
      if (fs.existsSync(file)) {
        const { width, height } = pngSize(file);
        const maxWidth = 575;
        const scale = Math.min(1, maxWidth / width);
        children.push(new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 160, after: 60 },
          children: [new ImageRun({
            type: 'png',
            data: fs.readFileSync(file),
            transformation: { width: Math.round(width * scale), height: Math.round(height * scale) },
          })],
        }));
      }
      children.push(new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 40, after: 200, line: 300 },
        children: [new TextRun({ text: caption, size: 19, font: bodyFont, color: '3D4A45' })],
      }));
      continue;
    }

    // 标题
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      const text = heading[2].trim();
      if (level === 1) {
        children.push(new Paragraph({
          heading: HeadingLevel.HEADING_1,
          pageBreakBefore: !text.startsWith('小组成员'),
          spacing: { before: 320, after: 220 },
          children: [new TextRun({
            text,
            bold: true,
            size: 32,
            font: { ascii: 'Times New Roman', eastAsia: '黑体' },
            color: '1C4A37',
          })],
        }));
      } else if (level === 2) {
        children.push(new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 280, after: 160 },
          children: [new TextRun({
            text, bold: true, size: 28, font: { ascii: 'Times New Roman', eastAsia: '黑体' }, color: '1F2D28',
          })],
        }));
      } else {
        children.push(new Paragraph({
          heading: level === 3 ? HeadingLevel.HEADING_3 : HeadingLevel.HEADING_4,
          spacing: { before: 200, after: 120 },
          children: [new TextRun({
            text, bold: true, size: 24, font: { ascii: 'Times New Roman', eastAsia: '黑体' }, color: '1F2D28',
          })],
        }));
      }
      continue;
    }

    if (line.trim() === '---') {
      children.push(new Paragraph({ children: [new PageBreak()] }));
      continue;
    }

    // 引用
    if (line.trim().startsWith('>')) {
      children.push(p(line.replace(/^>\s?/, ''), {
        indent: { left: 480 },
        shading: { fill: 'F6F8F7', type: ShadingType.CLEAR, color: 'auto' },
        run: { size: 20, italics: true },
      }));
      continue;
    }

    // 无序列表
    if (/^[-*]\s+/.test(line.trim())) {
      children.push(new Paragraph({
        bullet: { level: 0 },
        spacing: { line: 340, after: 80 },
        children: makeTextRuns(inlineRuns(line.trim().replace(/^[-*]\s+/, ''))),
      }));
      continue;
    }

    // 有序列表
    const ol = /^(\d+)\.\s+(.*)$/.exec(line.trim());
    if (ol) {
      children.push(new Paragraph({
        spacing: { line: 340, after: 80, left: 120 },
        children: makeTextRuns(inlineRuns(`${ol[1]}. ${ol[2]}`)),
      }));
      continue;
    }

    // 普通段落：首行缩进两字符
    children.push(p(line.trim(), { indent: { firstLine: 420 } }));
  }
  flushTable();

  const doc = new Document({
    creator: '邻里换项目组',
    title: '《高级软件工程》项目实践报告 · 社区闲置物品智能交换平台',
    description: '社区闲置物品智能交换平台（邻里换）项目实践报告',
    styles: {
      default: {
        document: { run: { font: bodyFont, size: 21 } },
      },
    },
    sections: [{
      properties: {
        page: {
          size: { width: 11906, height: 16838 }, // A4
          margin: { top: 1440, right: 1530, bottom: 1440, left: 1530 },
        },
      },
      footers: {
        default: new Footer({
          children: [new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ children: [PageNumber.CURRENT], size: 18, font: bodyFont })],
          })],
        }),
      },
      children,
    }],
  });

  const buffer = await Packer.toBuffer(doc);
  fs.writeFileSync(OUT_DOCX, buffer);
  return OUT_DOCX;
}

/* ---------------------------------------------------------------------- CLI */
const isMain = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;

if (isMain) {
  const md = assembleMarkdown();
  console.log(`[md] ${OUT_MD} (${md.length} 字)`);
  if (!process.argv.includes('--md-only')) {
    const file = await buildDocx();
    const size = fs.statSync(file).size;
    console.log(`[docx] ${file} (${(size / 1024).toFixed(0)} KB)`);
  }
}





