/**
 * 极简 SVG 绘图库：用于绘制 UML 用例图、活动图、架构图与统计图表。
 * 设计目标：坐标显式、输出可控，避免自动布局带来的重叠与歧义。
 */

export const FONT = "'Microsoft YaHei','PingFang SC','Segoe UI',sans-serif";
export const COLOR = {
  ink: '#1f2d28',
  sub: '#5b6a64',
  line: '#8a9a93',
  green: '#2f7d5b',
  greenLight: '#e6f5ee',
  amber: '#b7791f',
  amberLight: '#fdf3d7',
  blue: '#2563eb',
  blueLight: '#e5edff',
  grey: '#f2f5f3',
  white: '#ffffff',
  red: '#c0392b',
};

const escXml = (value) => String(value ?? '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export function svg(width, height, body, { background = '#ffffff' } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${FONT}">
  <defs>
    <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M0,0 L10,5 L0,10 z" fill="${COLOR.line}" />
    </marker>
    <marker id="arrowGreen" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M0,0 L10,5 L0,10 z" fill="${COLOR.green}" />
    </marker>
    <marker id="openArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
      <path d="M0,0 L10,5 L0,10" fill="none" stroke="${COLOR.line}" stroke-width="1.6" />
    </marker>
    <marker id="openArrowGreen" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
      <path d="M0,0 L10,5 L0,10" fill="none" stroke="${COLOR.green}" stroke-width="1.6" />
    </marker>
    <marker id="triangle" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="11" markerHeight="11" orient="auto-start-reverse">
      <path d="M0,0 L10,5 L0,10 z" fill="#ffffff" stroke="${COLOR.line}" stroke-width="1" />
    </marker>
    <marker id="diamondFilled" viewBox="0 0 12 12" refX="10" refY="6" markerWidth="12" markerHeight="12" orient="auto-start-reverse">
      <path d="M0,6 L6,0 L12,6 L6,12 z" fill="${COLOR.ink}" />
    </marker>
  </defs>
  <rect width="100%" height="100%" fill="${background}" />
  ${body}
</svg>`;
}

export function text(x, y, str, {
  size = 14, weight = 400, fill = COLOR.ink, anchor = 'middle', opacity = 1,
} = {}) {
  return `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" opacity="${opacity}">${escXml(str)}</text>`;
}

export function lines(x, y, arr, opts = {}) {
  const { lineHeight = 18, ...rest } = opts;
  return arr.map((line, index) => text(x, y + index * lineHeight, line, rest)).join('\n');
}

export function box(x, y, w, h, label, {
  fill = COLOR.white, stroke = COLOR.line, rx = 8, size = 14, weight = 600,
  textFill = COLOR.ink, lineHeight = 17, dashed = false, sw = 1.4,
} = {}) {
  const dashedAttr = dashed ? 'stroke-dasharray="5 4"' : '';
  const labels = Array.isArray(label) ? label : [label];
  const startY = y + h / 2 - ((labels.length - 1) * lineHeight) / 2 + size * 0.36;
  return `
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${dashedAttr} />
  ${lines(x + w / 2, startY, labels, { size, weight, fill: textFill, lineHeight })}`;
}

export function ellipse(cx, cy, rx, ry, label, {
  fill = '#fbfdfc', stroke = COLOR.line, size = 13, weight = 500, lineHeight = 16,
} = {}) {
  const labels = Array.isArray(label) ? label : [label];
  const startY = cy - ((labels.length - 1) * lineHeight) / 2 + size * 0.36;
  return `
  <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${stroke}" stroke-width="1.4" />
  ${lines(cx, startY, labels, { size, weight, lineHeight })}`;
}

export function actor(x, y, label, { size = 34, color = COLOR.green } = {}) {
  const r = 7;
  return `
  <g stroke="${color}" stroke-width="2" fill="none" stroke-linecap="round">
    <circle cx="${x}" cy="${y}" r="${r}" fill="#fff" />
    <path d="M${x} ${y + r} v14" />
    <path d="M${x - 11} ${y + r + 6} h22" />
    <path d="M${x} ${y + r + 14} l-9 12" />
    <path d="M${x} ${y + r + 14} l9 12" />
  </g>
  ${text(x, y + size + 14, label, { size: 13, weight: 600 })}`;
}

export function line(x1, y1, x2, y2, { stroke = COLOR.line, sw = 1.4, dashed = false, marker = 'arrow' } = {}) {
  const markerAttr = marker ? `marker-end="url(#${marker})"` : '';
  const dashedAttr = dashed ? 'stroke-dasharray="6 4"' : '';
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${sw}" ${dashedAttr} ${markerAttr} />`;
}

export function path(d, { stroke = COLOR.line, sw = 1.4, dashed = false, marker = 'arrow', fill = 'none' } = {}) {
  const markerAttr = marker ? `marker-end="url(#${marker})"` : '';
  const dashedAttr = dashed ? 'stroke-dasharray="6 4"' : '';
  return `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${dashedAttr} ${markerAttr} />`;
}

export function polyline(points, opts = {}) {
  const d = points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x} ${y}`).join(' ');
  return path(d, opts);
}

/** 业务用例：带箭头的关联线，可标注 <<include>> / <<extend>> */
export function relation(x1, y1, x2, y2, label = '', { dashed = false, marker = 'openArrow', labelOffset = -6 } = {}) {
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2 + labelOffset;
  return `${line(x1, y1, x2, y2, { dashed, marker })}
  ${label ? `<text x="${mx}" y="${my}" font-size="11" fill="${COLOR.sub}" text-anchor="middle">${escXml(label)}</text>` : ''}`;
}

/** 求椭圆边界上朝向某点的交点，用于画出不压住文字的关联线 */
export function ellipseEdge(cx, cy, rx, ry, tx, ty) {
  const dx = tx - cx;
  const dy = ty - cy;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const r = 1 / Math.sqrt((ux * ux) / (rx * rx) + (uy * uy) / (ry * ry));
  return [cx + ux * r, cy + uy * r];
}

/** 参与者 → 多个用例的"汇流排"式关联：横向主干 + 垂直走线，避免连线互相穿插 */
export function associateRail(ax, ay, targets, { rx = 100, ry = 34, busX, from = 'left' } = {}) {
  const ys = targets.map((t) => t.cy);
  const minY = Math.min(...ys, ay);
  const maxY = Math.max(...ys, ay);
  const parts = [];
  parts.push(line(ax, ay, busX, ay, { marker: null, sw: 1.15 }));
  parts.push(line(busX, minY, busX, maxY, { marker: null, sw: 1.15 }));
  for (const t of targets) {
    const x = from === 'left' ? t.cx - rx : t.cx + rx;
    parts.push(line(busX, t.cy, x, t.cy, { marker: null, sw: 1.15 }));
  }
  return parts.join('\n');
}

/** 参与者 → 用例的直线关联（端点落在椭圆边界上） */
export function associate(ax, ay, cc, { rx = 100, ry = 34, dashed = false, label = '' } = {}) {
  const [x2, y2] = ellipseEdge(cc.cx, cc.cy, rx, ry, ax, ay);
  const [x1, y1] = ellipseEdge(ax, ay, 16, 16, cc.cx, cc.cy);
  const body = line(x1, y1, x2, y2, { marker: null, sw: 1.15, dashed });
  const mid = label
    ? `<text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 4}" font-size="10.5" fill="${COLOR.sub}" text-anchor="middle">${escXml(label)}</text>`
    : '';
  return body + mid;
}

/** 活动图符号 */
export function startNode(cx, cy) {
  return `<circle cx="${cx}" cy="${cy}" r="10" fill="${COLOR.ink}" />`;
}

export function endNode(cx, cy) {
  return `<circle cx="${cx}" cy="${cy}" r="12" fill="none" stroke="${COLOR.ink}" stroke-width="1.6" />
  <circle cx="${cx}" cy="${cy}" r="7" fill="${COLOR.ink}" />`;
}

export function decision(cx, cy, w = 132, h = 62) {
  return `<path d="M${cx} ${cy - h / 2} L${cx + w / 2} ${cy} L${cx} ${cy + h / 2} L${cx - w / 2} ${cy} Z" fill="#fff8e6" stroke="${COLOR.amber}" stroke-width="1.5" />`;
}

export function swimlane(x, y, w, h, title, { fill = '#fafcfb', stroke = COLOR.line } = {}) {
  return `
  <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="1.2" />
  <rect x="${x}" y="${y}" width="${w}" height="38" fill="#eef4f1" stroke="${stroke}" stroke-width="1.2" />
  ${text(x + w / 2, y + 25, title, { size: 14, weight: 700, fill: COLOR.ink })}`;
}

/** 自绘柱状图（报告 6.4 数据可视化） */
export function barChart(x, y, w, h, data, {
  title = '', maxValue, color = COLOR.green, valueSuffix = '', labelSize = 12,
} = {}) {
  const max = maxValue || Math.max(...data.map((d) => d.value), 1);
  const padding = { top: 34, right: 12, bottom: 34, left: 40 };
  const innerW = w - padding.left - padding.right;
  const innerH = h - padding.top - padding.bottom;
  const slot = innerW / data.length;
  const barW = Math.min(46, slot * 0.55);

  const grid = [0, 0.25, 0.5, 0.75, 1].map((ratio) => {
    const gy = y + padding.top + innerH * (1 - ratio);
    return `<line x1="${x + padding.left}" y1="${gy}" x2="${x + w - padding.right}" y2="${gy}" stroke="#e8eeeb" />
      <text x="${x + padding.left - 8}" y="${gy + 4}" font-size="10" fill="${COLOR.sub}" text-anchor="end">${Math.round(max * ratio)}</text>`;
  }).join('');

  const bars = data.map((item, index) => {
    const bh = (item.value / max) * innerH;
    const bx = x + padding.left + slot * index + (slot - barW) / 2;
    const by = y + padding.top + innerH - bh;
    return `<rect x="${bx}" y="${by}" width="${barW}" height="${Math.max(bh, 1)}" rx="4" fill="${item.color || color}" />
      <text x="${bx + barW / 2}" y="${by - 6}" font-size="11" font-weight="700" fill="${COLOR.ink}" text-anchor="middle">${item.value}${valueSuffix}</text>
      <text x="${bx + barW / 2}" y="${y + h - padding.bottom + 18}" font-size="${labelSize}" fill="${COLOR.sub}" text-anchor="middle">${escXml(item.label)}</text>`;
  }).join('');

  return `${title ? text(x + w / 2, y + 18, title, { size: 13, weight: 700 }) : ''}${grid}${bars}`;
}

export function legend(x, y, items) {
  return items.map((item, index) => `
    <rect x="${x + index * 110}" y="${y - 9}" width="12" height="12" rx="3" fill="${item.color}" />
    ${text(x + index * 110 + 18, y + 1, item.label, { size: 11, anchor: 'start', fill: COLOR.sub })}
  `).join('');
}
