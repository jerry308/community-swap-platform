/**
 * 自定义 UML 图形：产品功能结构图、业务用例图、系统用例图、泳道活动图、架构图、甘特图、统计图。
 * 生成结果为 SVG，再由 render.mjs 转成报告用 PNG。
 */
import {
  COLOR, actor, associate, associateRail, barChart, box, decision, ellipse, ellipseEdge, endNode,
  legend, line, lines, path, polyline, relation, startNode, svg, swimlane, text,
} from './lib.mjs';

/* ---------------------------------------------------------------- 图 2-1 */
export function productStructure() {
  const modules = [
    { title: '用户与社区', items: ['注册与登录', '社区认证入群', '个人资料维护', '信用等级展示'] },
    { title: '闲置发布', items: ['图文发布', '智能打标', '内容合规审核', '上下架管理'] },
    { title: '智能匹配', items: ['双向匹配打分', '三方交换环', '个性化推荐', '语义找物搜索'] },
    { title: '交换流程', items: ['发起交换意向', '接受与协商', '交接确认交割', '互评与信用'] },
    { title: '信用与运营', items: ['信用分体系', '举报处理', '内容审核队列', '社区数据看板'] },
  ];
  const W = 1260;
  const colW = 224;
  const gap = 16;
  const startX = 38;
  const parts = [];
  parts.push(box(430, 26, 400, 56, '社区闲置物品智能交换平台', { fill: COLOR.green, stroke: COLOR.green, textFill: '#fff', size: 19, weight: 700 }));
  modules.forEach((mod, index) => {
    const x = startX + index * (colW + gap);
    const centerX = x + colW / 2;
    parts.push(box(x, 132, colW, 50, mod.title, { fill: COLOR.greenLight, stroke: COLOR.green, size: 15, weight: 700 }));
    parts.push(path(`M630 82 V110 H${centerX} V132`, { marker: null, stroke: COLOR.green }));
    mod.items.forEach((item, i) => {
      const y = 210 + i * 84;
      parts.push(box(x + 10, y, colW - 20, 66, item, { fill: '#fff', size: 13, weight: 500 }));
      parts.push(line(centerX, y - 40, centerX, y, { marker: null }));
    });
  });
  parts.push(text(W / 2, 586, '注：五大功能域按纵向职责划分，具体负责人见"小组成员及分工"；"智能匹配"与"信用与运营"为平台差异化能力。', { size: 12, fill: COLOR.sub }));
  return svg(W, 610, parts.join('\n'));
}

/* ---------------------------------------------------------------- 图 3-1 */
export function businessUseCase() {
  const W = 1300;
  const H = 800;
  const parts = [];
  const bx = 400;
  const bw = 560;
  const by = 60;
  const bh = 620;
  parts.push(`<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="14" fill="#fbfdfc" stroke="${COLOR.line}" stroke-width="1.4" />`);
  parts.push(text(bx + bw / 2, by + 32, '社区闲置物品智能交换平台（业务边界）', { size: 15, weight: 700 }));

  const UC = [
    { id: 'join', label: ['实名认证', '加入社区'], cx: 520, cy: 150 },
    { id: 'publish', label: ['发布闲置物品'], cx: 520, cy: 240 },
    { id: 'match', label: ['智能撮合', '换物对象'], cx: 520, cy: 330 },
    { id: 'ask', label: ['发起交换意向'], cx: 520, cy: 420 },
    { id: 'meet', label: ['约定交接', '时间地点'], cx: 520, cy: 510 },
    { id: 'settle', label: ['确认交割', '与互评'], cx: 520, cy: 600 },
    { id: 'ops', label: ['运营数据分析'], cx: 810, cy: 240 },
    { id: 'gov', label: ['内容治理与', '举报处理'], cx: 810, cy: 330 },
    { id: 'credit', label: ['信用分与', '口碑累积'], cx: 810, cy: 600 },
  ];
  const byId = Object.fromEntries(UC.map((u) => [u.id, u]));

  parts.push(relation(byId.settle.cx + 100, byId.settle.cy - 6, byId.credit.cx - 100, byId.credit.cy + 6, '<<include>>', { dashed: true, labelOffset: -4 }));

  for (const u of UC) parts.push(ellipse(u.cx, u.cy, 100, 34, u.label, { fill: '#fff', size: 13 }));

  parts.push(actor(150, 400, '居民（邻居）'));
  parts.push(actor(1170, 330, '社区管理员'));
  parts.push(actor(1170, 200, '平台运营'));
  parts.push(actor(150, 90, '实名认证服务'));
  parts.push(actor(150, 700, '地图位置服务'));

  parts.push(associateRail(168, 408, ['join', 'publish', 'match', 'ask', 'meet', 'settle'].map((id) => byId[id]), { rx: 100, ry: 34, busX: 370 }));
  parts.push(associate(1152, 338, byId.gov, { rx: 100, ry: 34 }));
  parts.push(associate(1152, 208, byId.ops, { rx: 100, ry: 34 }));
  parts.push(associate(168, 98, byId.join, { rx: 100, ry: 34, dashed: true }));
  parts.push(associate(168, 708, byId.match, { rx: 100, ry: 34, dashed: true }));
  parts.push(associate(168, 708, byId.meet, { rx: 100, ry: 34, dashed: true }));

  parts.push(text(30, 772, '说明：实线为参与关系，虚线为对外部能力的依赖；<<include>> 表示被包含的必要子流程。', { size: 12, fill: COLOR.sub, anchor: 'start' }));
  return svg(W, H, parts.join('\n'));
}

/* ---------------------------------------------------------------- 图 3-2 */
export function activityDiagram() {
  const W = 1240;
  const H = 1080;
  const parts = [];
  const laneY = 40;
  const laneH = 1000;
  parts.push(swimlane(20, laneY, 380, laneH, '居民（物品所有者 / 交换双方）'));
  parts.push(swimlane(420, laneY, 400, laneH, '平台（AI 与业务规则）'));
  parts.push(swimlane(840, laneY, 380, laneH, '社区管理员 / 平台运营'));

  const cx1 = 210;
  const cx2 = 620;
  const cx3 = 1030;
  const w1 = 240;
  const w2 = 280;
  const w3 = 240;

  const node = (cx, w, cy, h, label, opts = {}) => box(cx - w / 2, cy - h / 2, w, h, label, { size: 12.5, weight: 500, ...opts });

  parts.push(startNode(cx1, 88));
  parts.push(node(cx1, w1, 150, 50, '发布 / 编辑闲置物品'));
  parts.push(line(cx1, 98, cx1, 125));

  parts.push(node(cx2, w2, 150, 56, ['智能打标 + 内容合规校验', '（词典规则 / 关键词命中）'], { fill: COLOR.greenLight, stroke: COLOR.green }));
  parts.push(line(cx1 + w1 / 2, 150, cx2 - w2 / 2, 150, { marker: 'arrow' }));

  parts.push(decision(cx2, 236, 150, 66));
  parts.push(lines(cx2, 232, ['是否合规'], { size: 12, weight: 600 }));
  parts.push(line(cx2, 178, cx2, 203, { marker: 'arrow' }));
  parts.push(text(cx2 + 16, 196, '是', { size: 11, fill: COLOR.green, anchor: 'start' }));

  parts.push(node(cx2, w2, 340, 56, ['写入向量索引', '并进入可交换池'], { fill: '#fff' }));
  parts.push(line(cx2, 269, cx2, 312, { marker: 'arrow' }));

  parts.push(node(cx3, w3, 236, 56, ['人工审核队列', '（管理员复核）'], { fill: COLOR.amberLight, stroke: COLOR.amber }));
  parts.push(line(cx2 + 75, 236, cx3 - w3 / 2, 236, { marker: 'arrow' }));
  parts.push(text(cx2 + 96, 226, '否', { size: 11, fill: COLOR.amber }));

  parts.push(decision(cx3, 336, 140, 64));
  parts.push(lines(cx3, 332, ['审核通过'], { size: 12, weight: 600 }));
  parts.push(line(cx3, 264, cx3, 304, { marker: 'arrow' }));
  parts.push(polyline([[cx3 - 70, 336], [cx2 + 170, 336], [cx2 + 170, 336]], { marker: null }));
  parts.push(path(`M${cx3 - 70} 336 H${cx2 + 140}`, { marker: 'arrow', stroke: COLOR.line }));
  parts.push(text(cx3 - 86, 326, '是', { size: 11, fill: COLOR.green }));

  parts.push(node(cx3, 220, 430, 50, ['驳回并通知发布人'], { fill: '#fdecec', stroke: COLOR.red }));
  parts.push(line(cx3, 368, cx3, 405, { marker: 'arrow' }));
  parts.push(text(cx3 + 20, 392, '否', { size: 11, fill: COLOR.red, anchor: 'start' }));
  parts.push(endNode(cx3, 500));
  parts.push(line(cx3, 455, cx3, 488, { marker: 'arrow' }));

  parts.push(node(cx2, w2, 424, 56, ['计算双向匹配分', '与三方交换环候选'], { fill: COLOR.greenLight, stroke: COLOR.green }));
  parts.push(line(cx2, 368, cx2, 396, { marker: 'arrow' }));

  parts.push(node(cx1, w1, 424, 50, '查看匹配结果'));
  parts.push(line(cx2 - w2 / 2, 424, cx1 + w1 / 2, 424, { marker: 'arrow' }));

  parts.push(decision(cx1, 506, 150, 66));
  parts.push(lines(cx1, 502, ['是否有意向'], { size: 12, weight: 600 }));
  parts.push(line(cx1, 449, cx1, 473, { marker: 'arrow' }));

  parts.push(node(cx1, w1, 592, 50, '发起交换 / 三方确认'));
  parts.push(line(cx1, 539, cx1, 567, { marker: 'arrow' }));
  parts.push(text(cx1 + 18, 556, '是', { size: 11, fill: COLOR.green, anchor: 'start' }));

  parts.push(node(cx2, w2, 592, 56, ['锁定物品状态', '并推送通知'], { fill: '#fff' }));
  parts.push(line(cx1 + w1 / 2, 592, cx2 - w2 / 2, 592, { marker: 'arrow' }));

  parts.push(node(cx1, w1, 682, 50, '约定交接时间地点'));
  parts.push(line(cx1, 617, cx1, 657, { marker: 'arrow' }));

  parts.push(decision(cx2, 682, 150, 66));
  parts.push(lines(cx2, 678, ['双方确认'], { size: 12, weight: 600 }));
  parts.push(path(`M${cx1 + w1 / 2} 690 H${cx2 - 75}`, { marker: 'arrow' }));

  parts.push(node(cx1, w1, 772, 50, '线下当面交接实物'));
  parts.push(line(cx1, 707, cx1, 747, { marker: 'arrow' }));
  parts.push(text(cx1 + 18, 730, '是', { size: 11, fill: COLOR.green, anchor: 'start' }));

  parts.push(node(cx2, w2, 772, 56, ['所有权交割 + 信用加分', '（事务保证原子性）'], { fill: COLOR.greenLight, stroke: COLOR.green }));
  parts.push(path(`M${cx2} 715 V744`, { marker: 'arrow' }));

  parts.push(node(cx1, w1, 862, 50, '互评与反馈'));
  parts.push(line(cx1, 797, cx1, 837, { marker: 'arrow' }));

  parts.push(node(cx2, w2, 862, 50, '更新信用分与口碑'));
  parts.push(line(cx1 + w1 / 2, 862, cx2 - w2 / 2, 862, { marker: 'arrow' }));

  parts.push(endNode(cx1, 940));
  parts.push(line(cx1, 887, cx1, 928, { marker: 'arrow' }));

  // 举报分支：从"线下交接"下方绕行至管理员泳道，避免穿过"双方确认"判断
  parts.push(path(`M${cx1} 795 V622 H${cx3} V646`, { stroke: COLOR.amber, dashed: true, marker: 'arrow' }));
  parts.push(text(cx1 + 10, 612, '发现问题可随时举报', { size: 11, fill: COLOR.amber, anchor: 'start' }));

  parts.push(node(cx3, 220, 674, 50, ['受理邻居举报', '并核实'], { fill: COLOR.amberLight, stroke: COLOR.amber }));

  parts.push(decision(cx3, 762, 150, 64));
  parts.push(lines(cx3, 758, ['是否违规'], { size: 12, weight: 600 }));
  parts.push(line(cx3, 699, cx3, 730, { marker: 'arrow' }));

  parts.push(node(cx3, 220, 850, 50, ['下架物品 + 扣除信用分'], { fill: '#fdecec', stroke: COLOR.red }));
  parts.push(line(cx3, 794, cx3, 825, { marker: 'arrow' }));
  parts.push(text(cx3 + 20, 812, '是', { size: 11, fill: COLOR.red, anchor: 'start' }));

  return svg(W, H, parts.join('\n'));
}

/* ---------------------------------------------------------------- 图 3-3 */
export function systemUseCase() {
  const W = 1420;
  const H = 920;
  const parts = [];

  // 居民端子边界
  parts.push(`<rect x="300" y="60" width="560" height="780" rx="14" fill="#fbfdfc" stroke="${COLOR.line}" stroke-width="1.4" />`);
  parts.push(text(580, 92, '居民端', { size: 14, weight: 700 }));
  // 运营端子边界
  parts.push(`<rect x="920" y="60" width="320" height="360" rx="14" fill="#fbf9f4" stroke="${COLOR.line}" stroke-width="1.4" />`);
  parts.push(text(1080, 92, '运营管理端', { size: 14, weight: 700 }));

  const LEFT = [
    { id: 'login', label: ['注册 / 登录'], cx: 430, cy: 150 },
    { id: 'browse', label: ['浏览与搜索'], cx: 430, cy: 250 },
    { id: 'publish', label: ['发布闲置'], cx: 430, cy: 350 },
    { id: 'match', label: ['智能匹配'], cx: 430, cy: 450 },
    { id: 'exchange', label: ['处理交换单'], cx: 430, cy: 550 },
    { id: 'msg', label: ['站内消息'], cx: 430, cy: 650 },
    { id: 'report', label: ['收藏与举报'], cx: 430, cy: 750 },
  ];
  const RIGHT = [
    { id: 'tag', label: ['智能打标'], cx: 700, cy: 350 },
    { id: 'pair', label: ['双向匹配'], cx: 700, cy: 450 },
    { id: 'chain', label: ['三方交换环'], cx: 700, cy: 530 },
    { id: 'credit', label: ['信用与评价'], cx: 700, cy: 650 },
  ];
  const OPS = [
    { id: 'audit', label: ['内容审核'], cx: 1080, cy: 150 },
    { id: 'handle', label: ['举报处理'], cx: 1080, cy: 245 },
    { id: 'dash', label: ['运营看板'], cx: 1080, cy: 340 },
  ];
  const byId = Object.fromEntries([...LEFT, ...RIGHT, ...OPS].map((u) => [u.id, u]));

  parts.push(relation(byId.publish.cx + 95, byId.publish.cy, byId.tag.cx - 82, byId.tag.cy, '<<include>>', { dashed: true, labelOffset: -8 }));
  parts.push(relation(byId.match.cx + 95, byId.match.cy - 4, byId.pair.cx - 82, byId.pair.cy + 4, '<<include>>', { dashed: true, labelOffset: -8 }));
  parts.push(relation(byId.match.cx + 92, byId.match.cy + 14, byId.chain.cx - 82, byId.chain.cy - 10, '<<extend>>', { dashed: true, labelOffset: 4 }));
  parts.push(relation(byId.exchange.cx + 92, byId.exchange.cy + 8, byId.credit.cx - 82, byId.credit.cy - 6, '<<include>>', { dashed: true, labelOffset: 6 }));

  for (const u of [...LEFT, ...RIGHT]) parts.push(ellipse(u.cx, u.cy, u.id === 'login' ? 92 : 84, 32, u.label, { fill: '#fff', size: 12.5 }));
  for (const u of OPS) parts.push(ellipse(u.cx, u.cy, 86, 30, u.label, { fill: '#fff', size: 12.5 }));

  parts.push(actor(160, 430, '居民'));
  parts.push(actor(1300, 200, '社区管理员'));
  parts.push(actor(1300, 380, '平台运营'));

  parts.push(associateRail(178, 438, LEFT, { rx: 84, ry: 32, busX: 330 }));
  parts.push(associate(1282, 208, byId.audit, { rx: 86, ry: 30 }));
  parts.push(associate(1282, 208, byId.handle, { rx: 86, ry: 30 }));
  parts.push(associate(1282, 388, byId.dash, { rx: 86, ry: 30 }));
  parts.push(associate(1282, 388, byId.handle, { rx: 86, ry: 30 }));

  parts.push(text(340, 888, '说明：居民通过"发布闲置"触发智能打标，通过"智能匹配"获得双向匹配与三方交换环建议；运营角色负责内容审核、举报处理与数据看板。', { size: 12, fill: COLOR.sub, anchor: 'start' }));
  return svg(W, H, parts.join('\n'));
}

/* ---------------------------------------------------------------- 图 4-1 */
export function architecture() {
  const W = 1300;
  const H = 860;
  const parts = [];
  const layers = [
    {
      title: '表现层  Web 单页应用（原生 ES Modules，无框架依赖）',
      color: '#eaf5ef',
      items: ['发现页 / 语义搜索', '物品详情与交换弹窗', '发布与 AI 标签', '智能匹配结果', '交换与交换环', '消息中心', '个人中心', '运营看板'],
    },
    {
      title: '接口层  Express 5 Router',
      color: '#eef3ff',
      items: ['JWT 鉴权中间件', 'Zod 参数校验', '统一错误处理', '分页与响应封装', '静态资源托管', '健康检查'],
    },
    {
      title: '应用服务层  用例编排',
      color: '#fdf6e7',
      items: ['认证与社区', '物品管理', '交换流程', '交换环事务', '消息通知', '评价与信用', '运营审核'],
    },
    {
      title: '领域能力层  算法与规则',
      color: '#f3ecff',
      items: ['双向匹配打分', '三方环搜索', '个性化推荐', '意图解析', '文本向量', '信用规则', '内容合规'],
    },
    {
      title: '数据与基础设施',
      color: '#f1f4f3',
      items: ['SQLite 仓储（node:sqlite）', '事务与索引', '演示数据种子', 'GitHub Actions CI', 'Codespaces devcontainer'],
    },
  ];
  let y = 40;
  layers.forEach((layer, index) => {
    const h = 118;
    parts.push(`<rect x="40" y="${y}" width="${W - 80}" height="${h}" rx="12" fill="${layer.color}" stroke="#dfe7e3" />`);
    parts.push(text(60, y + 26, layer.title, { size: 14, weight: 700, anchor: 'start' }));
    const itemW = (W - 80 - 40 - (layer.items.length - 1) * 10) / layer.items.length;
    layer.items.forEach((item, i) => {
      const x = 60 + i * (itemW + 10);
      parts.push(box(x, y + 40, itemW, 54, item, { fill: '#ffffff', stroke: '#d8e2dd', rx: 8, size: 12, weight: 500 }));
    });
    if (index < layers.length - 1) {
      parts.push(line(W / 2, y + h, W / 2, y + h + 22, { marker: 'arrow', sw: 1.8 }));
    }
    y += h + 22;
  });
  parts.push(text(W / 2, y + 30, '部署：单进程 Node.js 服务同时托管 REST API 与静态前端；数据落地 SQLite，可一键启动与复现。', { size: 12.5, fill: COLOR.sub }));
  return svg(W, y + 50, parts.join('\n'));
}

/* -------------------------------------------------------------- 图 2-4 */
export function gantt() {
  const W = 1260;
  const weeks = 8;
  const labelW = 240;
  const chartW = W - labelW - 80;
  const rowH = 46;
  const top = 90;
  const tasks = [
    { name: '业务分析与建模', start: 1, span: 1.5, color: '#3aa878' },
    { name: '需求分析与用例建模', start: 1.5, span: 1.5, color: '#34926a' },
    { name: '架构与详细设计', start: 3, span: 1.5, color: '#2f7d5b' },
    { name: '核心功能实现（迭代一）', start: 4, span: 1.5, color: '#d97706' },
    { name: '智能匹配与交换环（迭代二）', start: 5, span: 1.5, color: '#b7791f' },
    { name: '测试与缺陷修复', start: 6, span: 1.5, color: '#2563eb' },
    { name: '报告撰写与答辩准备', start: 6.5, span: 1.5, color: '#6b7a74' },
  ];
  const H = top + tasks.length * rowH + 58;
  const parts = [];
  parts.push(text(W / 2, 40, '项目计划（8 周 / 2 个迭代）', { size: 16, weight: 700 }));
  for (let i = 0; i <= weeks; i += 1) {
    const x = labelW + (chartW / weeks) * i;
    parts.push(`<line x1="${x}" y1="${top - 20}" x2="${x}" y2="${H - 46}" stroke="#e8eeeb" />`);
    if (i < weeks) parts.push(text(x + chartW / weeks / 2, top - 28, `第 ${i + 1} 周`, { size: 11, fill: COLOR.sub }));
  }
  tasks.forEach((task, index) => {
    const y = top + index * rowH;
    parts.push(text(40, y + 26, task.name, { size: 13, anchor: 'start' }));
    const x = labelW + (chartW / weeks) * (task.start - 1);
    const w = (chartW / weeks) * task.span;
    parts.push(`<rect x="${x}" y="${y + 10}" width="${w}" height="24" rx="6" fill="${task.color}" opacity="0.9" />`);
    parts.push(text(x + w / 2, y + 27, `${task.span} 周`, { size: 11, fill: '#fff', weight: 600 }));
  });
  const milestones = [
    { at: 3, label: '里程碑 1：需求与设计评审' },
    { at: 6, label: '里程碑 2：功能可用演示' },
  ];
  milestones.forEach((m) => {
    const x = labelW + (chartW / weeks) * m.at;
    parts.push(`<line x1="${x}" y1="${top - 12}" x2="${x}" y2="${H - 40}" stroke="${COLOR.amber}" stroke-dasharray="5 4" />`);
    parts.push(text(x + 6, H - 24, m.label, { size: 11, fill: COLOR.amber, anchor: 'start' }));
  });
  return svg(W, H, parts.join('\n'));
}

/* -------------------------------------------------------------- 图 6-x */
export function testDistribution(data) {
  const W = 1200;
  const H = 440;
  const parts = [];
  parts.push(barChart(10, 10, 570, 400, data.modules, { title: '（a）各模块自动化用例数量', color: COLOR.green }));
  parts.push(barChart(600, 10, 570, 400, data.defects, { title: '（b）缺陷按严重等级分布', color: COLOR.amber }));
  return svg(W, H, parts.join('\n'));
}

export function aiMetrics(data) {
  const W = 1200;
  const H = 440;
  const parts = [];
  parts.push(barChart(10, 10, 570, 400, data.aiRatio, { title: '（a）核心模块 AI 生成代码占比（%）', color: COLOR.blue, valueSuffix: '%', maxValue: 100 }));
  parts.push(barChart(600, 10, 570, 400, data.rounds, { title: '（b）提示词轮次分布（功能数）', color: '#8b5cf6' }));
  parts.push(legend(620, 430, [{ label: '功能个数', color: '#8b5cf6' }]));
  return svg(W, H, parts.join('\n'));
}


