/**
 * 轻量中文文本处理：无需第三方分词器，面向"物品标题 + 期望交换"这类短文本。
 * 策略：领域词典命中（高权重）+ 汉字二元组（覆盖未登录词）+ 英文/数字词。
 * 该模块是智能匹配、自然语言搜索、推荐三条链路的公共底座。
 */

export const CATEGORY_TERMS = {
  book: ['书', '小说', '教材', '绘本', '杂志', '漫画', '词典', '文集', '诗集', '教辅'],
  digital: ['手机', '电脑', '笔记本', '平板', '键盘', '鼠标', '显示器', '耳机', '音箱', '相机', '路由器', '充电', '硬盘', '手表', '投影', '电子书', '阅读器', 'kindle'],
  furniture: ['桌', '椅子', '书架', '柜', '沙发', '床', '茶几', '衣架', '置物架', '凳子'],
  appliance: ['台灯', '电饭煲', '电风扇', '风扇', '吹风机', '加湿器', '空气炸锅', '微波炉', '电磁炉', '吸尘器', '电水壶', '冰箱', '洗衣机', '咖啡机', '取暖器', '净化器', '挂烫机', '香薰机'],
  clothing: ['衣服', '外套', '羽绒服', '鞋', '背包', '围巾', '裙子', '裤子', '帽子', '童装', '大衣'],
  toy: ['玩具', '乐高', '拼图', '积木', '模型', '娃娃', '手办', '滑板车', '童车', '婴儿车', '推车', '餐椅'],
  sports: ['跑步机', '自行车', '瑜伽', '哑铃', '滑板', '球拍', '帐篷', '登山', '露营', '钓鱼', '钓鱼竿', '羽毛球', '篮球', '健身'],
  tool: ['工具', '电钻', '扳手', '螺丝刀', '梯子', '工具箱', '卷尺', '锯', '园艺'],
  kitchen: ['锅', '碗', '盘', '刀', '砧板', '餐具', '水杯', '保温杯', '茶具', '咖啡壶', '养生壶', '破壁机', '豆浆机', '手冲壶'],
  plant: ['绿植', '花', '盆栽', '多肉', '花盆', '花架', '绿萝'],
};

/** 同义词 → 规范词，解决"单车/脚踏车/自行车"这类表达差异 */
export const SYNONYMS = {
  单车: '自行车', 脚踏车: '自行车', 山地车: '自行车',
  笔记本: '电脑', 笔电: '电脑', 台式机: '电脑',
  电扇: '电风扇', 风扇: '电风扇',
  婴儿车: '童车', 宝宝车: '童车',
  教材书: '教材', 课本: '教材',
};

const CATEGORY_OF_TERM = new Map();
for (const [cat, terms] of Object.entries(CATEGORY_TERMS)) {
  for (const term of terms) {
    CATEGORY_OF_TERM.set(term, cat);
    const canonical = SYNONYMS[term];
    if (canonical && !CATEGORY_OF_TERM.has(canonical)) CATEGORY_OF_TERM.set(canonical, cat);
  }
}
for (const [alias, canonical] of Object.entries(SYNONYMS)) {
  if (!CATEGORY_OF_TERM.has(alias) && CATEGORY_OF_TERM.has(canonical)) {
    CATEGORY_OF_TERM.set(alias, CATEGORY_OF_TERM.get(canonical));
  }
}

const ALL_TERMS = [...CATEGORY_OF_TERM.keys()].sort((a, b) => b.length - a.length);

export function categoryOf(text = '') {
  for (const term of ALL_TERMS) {
    if (text.includes(term)) return CATEGORY_OF_TERM.get(term);
  }
  return null;
}

/** 按出现顺序抽取实体词，长词优先并去重 */
export function detectTerms(text = '') {
  const raw = String(text || '');
  const matches = [];
  for (const term of ALL_TERMS) {
    let from = 0;
    for (;;) {
      const idx = raw.indexOf(term, from);
      if (idx === -1) break;
      matches.push({ term, idx, len: term.length });
      from = idx + term.length;
    }
  }
  matches.sort((a, b) => a.idx - b.idx || b.len - a.len);

  const found = [];
  const spans = [];
  for (const m of matches) {
    if (spans.some(([start, end]) => m.idx >= start && m.idx + m.len <= end)) continue;
    const canonical = SYNONYMS[m.term] || m.term;
    if (!found.includes(canonical)) found.push(canonical);
    spans.push([m.idx, m.idx + m.len]);
  }
  return found;
}

/**
 * 分词：返回加权前的 token 序列。
 * 词典词会重复出现两次以提升权重，同时注入 `#cat:` 类别 token 建立语义桥。
 */
export function tokenize(text = '') {
  const raw = String(text || '').toLowerCase();
  const tokens = [];

  for (const word of raw.match(/[a-z0-9+#]{2,}/g) || []) tokens.push(word);

  const runs = raw.match(/[\u4e00-\u9fa5]+/g) || [];
  for (const run of runs) {
    let matched = false;
    for (const term of ALL_TERMS) {
      if (run.includes(term)) {
        const canonical = SYNONYMS[term] || term;
        tokens.push(`w:${canonical}`, `w:${canonical}`);
        tokens.push(`#cat:${CATEGORY_OF_TERM.get(term)}`);
        matched = true;
      }
    }
    if (run.length === 1) {
      tokens.push(run);
    } else {
      for (let i = 0; i < run.length - 1; i += 1) tokens.push(run.slice(i, i + 2));
    }
    if (!matched && run.length >= 2) tokens.push(run);
  }
  return tokens;
}

export function termFrequency(tokens) {
  const tf = new Map();
  for (const token of tokens) tf.set(token, (tf.get(token) || 0) + 1);
  return tf;
}

/** 逆文档频率：语料越集中，区分度越低 */
export function buildIdf(documents) {
  const df = new Map();
  for (const tf of documents) {
    for (const token of tf.keys()) df.set(token, (df.get(token) || 0) + 1);
  }
  const total = documents.length || 1;
  const idf = new Map();
  for (const [token, freq] of df) idf.set(token, Math.log((1 + total) / (1 + freq)) + 1);
  return idf;
}

/** 由 token 频次构造 tf-idf 稀疏向量 */
export function toVector(tf, idf) {
  const vector = new Map();
  let norm = 0;
  for (const [token, freq] of tf) {
    const weight = (1 + Math.log(freq)) * (idf.get(token) ?? 1.5);
    vector.set(token, weight);
    norm += weight * weight;
  }
  return { vector, norm: Math.sqrt(norm) || 1 };
}

/** 余弦相似度，返回值域 [0,1] */
export function cosine(a, b) {
  const [x, y] = a.vector.size <= b.vector.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [token, weight] of x.vector) {
    const other = y.vector.get(token);
    if (other) dot += weight * other;
  }
  return Math.max(0, Math.min(1, dot / (a.norm * b.norm)));
}

/** 面向调用方的便捷函数：一次性对文本集合建立向量空间 */
export function createVectorSpace(texts) {
  const tfs = texts.map((t) => termFrequency(tokenize(t)));
  const idf = buildIdf(tfs);
  return {
    idf,
    embed(text) {
      return toVector(termFrequency(tokenize(text)), idf);
    },
    similarity(x, y) {
      return cosine(x, y);
    },
  };
}
