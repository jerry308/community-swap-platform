/**
 * 智能匹配引擎
 * ---------------------------------------------------------------------------
 * 1) 双向匹配（Two-way Match）：为我的一件物品寻找"我愿意换、对方也愿意换"的物品，
 *    打分由文本意图相似度、价值接近度、信任分、社区距离、发布时间共同决定。
 * 2) 交换环匹配（Barter Cycle / 三方交换）：当双方意愿无法配对时，通过有向图
 *    DFS 搜索长度为 3 的交换环（A→B→C→A），把"三件物品的错位需求"撮合在一起。
 *
 * 复杂度：设可用物品数为 N，单节点候选数为 K（默认 6），
 *        双向匹配 O(N)，交换环搜索 O(N·K²)，在社区量级（数千件）下可实时响应。
 */
import { RULES } from '../config.js';
import { cosine, createVectorSpace, detectTerms, tokenize, termFrequency, buildIdf, toVector } from './text.js';

const DAY = 86400000;

export function safeTags(row) {
  try {
    const parsed = JSON.parse(row.tags || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** 物品文档 = 标题 + 描述 + 标签 + 类别桥；期望文档 = 期望交换描述 */
function itemText(item) {
  return `${item.title} ${item.description || ''} ${safeTags(item).join(' ')}`;
}

function itemTokens(item) {
  const tokens = tokenize(itemText(item));
  const category = String(item.category || 'other');
  tokens.push(`#cat:${category}`, `#cat:${category}`);
  return tokens;
}

const expectationTokens = (item) => tokenize(String(item.expected_exchange || ''));

/**
 * 双通道意图相似度：
 *   通道 1 —— tf-idf 余弦，捕捉"护眼台灯"与"台灯"这类语义泛化；
 *   通道 2 —— 领域词典命中率，保证"写了台灯就该匹配台灯"这类硬约束不被长描述稀释。
 * 两者加权融合，明显改善短文本 + 长描述不对称时的排序质量。
 */
export function intentSimilarity(expectText, item, space, vector, cosineWeight = 0.55) {
  if (!expectText || !String(expectText).trim()) return 0;
  const semantic = clamp01(cosine(space.embed(expectText), vector));
  // 只用长度 ≥2 的实体词做硬匹配，避免"桌"命中"桌面"这类单字误伤
  const terms = detectTerms(expectText).filter((term) => term.length >= 2);
  // 词典未覆盖的表达（如"电子书阅读器"）退回纯语义通道，避免关键词通道把分数压低
  if (terms.length === 0) return semantic;
  const hay = itemText(item);
  const hits = terms.filter((term) => hay.includes(term)).length;
  const keyword = hits / terms.length;
  return clamp01(cosineWeight * semantic + (1 - cosineWeight) * keyword);
}

export function loadPool(db, { includeStatuses = ['available'] } = {}) {
  const placeholders = includeStatuses.map(() => '?').join(',');
  return db.prepare(`
    SELECT i.*, u.nickname AS owner_nickname, u.credit_score AS owner_credit,
           u.community_id AS owner_community, c.name AS community_name,
           c.lat AS community_lat, c.lng AS community_lng
      FROM items i
      JOIN users u ON u.id = i.owner_id
      LEFT JOIN communities c ON c.id = i.community_id
     WHERE i.status IN (${placeholders})
  `).all(...includeStatuses);
}

/**
 * 构建向量空间：语料 = 池中所有物品文档。
 * 期望文本复用同一 idf，保证"物品 vs 期望"两类文档在同一空间内可比。
 */
export function buildSpace(pool) {
  const tfs = pool.map(itemTokens).map(termFrequency);
  const idf = buildIdf(tfs);
  const vectors = new Map();
  pool.forEach((item, index) => vectors.set(item.id, toVector(tfs[index], idf)));
  return {
    idf,
    vectors,
    embed(text) {
      return toVector(termFrequency(tokenize(text)), idf);
    },
    embedItem(item) {
      return toVector(termFrequency(itemTokens(item)), idf);
    },
  };
}

const clamp01 = (n) => Math.max(0, Math.min(1, n));
const ageDays = (iso, nowMs = Date.now()) => {
  const t = Date.parse(iso || '');
  return Number.isFinite(t) ? Math.max(0, (nowMs - t) / DAY) : 30;
};

export function levelOf(score) {
  return RULES.levels.find((lv) => score >= lv.min) || RULES.levels[RULES.levels.length - 1];
}

/**
 * 单件物品的双向匹配打分。
 * @returns {{score:number, breakdown:object, reasons:string[]}}
 */
export function scoreMatch(source, candidate, space, { expectOwn = '', expectOther = '' } = {}) {
  const vSource = space.vectorOf(source);
  const vCandidate = space.vectorOf(candidate);

  const ownExpect = expectOwn || source.expected_exchange || '';
  const otherExpect = expectOther || candidate.expected_exchange || '';

  // 双通道意图相似度：tf-idf 余弦 + 领域词典命中率
  const want = ownExpect
    ? intentSimilarity(ownExpect, candidate, space, vCandidate)
    : 0.4 * cosine(vSource, vCandidate) + 0.2;
  const back = otherExpect
    ? intentSimilarity(otherExpect, source, space, vSource)
    : 0.35;

  const valueA = Number(source.est_value) || 0;
  const valueB = Number(candidate.est_value) || 0;
  const valueFit = valueA === 0 && valueB === 0
    ? 0.75
    : 1 - Math.abs(valueA - valueB) / Math.max(valueA, valueB, 1);

  const proximity = source.community_id && source.community_id === candidate.community_id ? 1 : 0.55;
  const trust = clamp01((Number(candidate.owner_credit) || 60) / 100);
  const freshness = Math.exp(-ageDays(candidate.created_at) / 45);

  const breakdown = {
    want: Math.round(want * 1000) / 1000,
    back: Math.round(back * 1000) / 1000,
    valueFit: Math.round(clamp01(valueFit) * 1000) / 1000,
    proximity: Math.round(proximity * 1000) / 1000,
    trust: Math.round(trust * 1000) / 1000,
    freshness: Math.round(freshness * 1000) / 1000,
  };

  let score = 100 * (
    0.38 * breakdown.want
    + 0.22 * breakdown.back
    + 0.12 * breakdown.valueFit
    + 0.12 * breakdown.trust
    + 0.10 * breakdown.proximity
    + 0.06 * breakdown.freshness
  );
  if (breakdown.want >= 0.55 && breakdown.back >= 0.55) score *= 1.08; // 双向命中加成
  score = Math.min(99, Math.round(score * 10) / 10);

  const reasons = [];
  if (breakdown.want >= 0.55) reasons.push('与你的期望描述高度吻合');
  else if (breakdown.want >= 0.3) reasons.push('与你想要的物品接近');
  if (breakdown.back >= 0.55) reasons.push('对方明确在找这类物品');
  if (breakdown.proximity === 1) reasons.push('同社区，步行即可面交');
  if (breakdown.valueFit >= 0.8) reasons.push('双方估值接近，无需补差');
  if (breakdown.trust >= 0.85) reasons.push('邻居信用分较高');
  if (reasons.length === 0) reasons.push('综合标签与类别匹配推荐');

  return { score, breakdown, reasons };
}

function withVectorCache(space, pool) {
  const cache = new Map();
  return {
    ...space,
    vectorOf(item) {
      if (cache.has(item.id)) return cache.get(item.id);
      const vec = space.embedItem(item);
      cache.set(item.id, vec);
      return vec;
    },
    embed: space.embed,
  };
}

/**
 * 为我的一件物品寻找可交换的候选物品（双向匹配）。
 */
export function findMatches(db, itemId, { limit = 12 } = {}) {
  const pool = loadPool(db);
  const source = pool.find((it) => it.id === Number(itemId))
    || db.prepare('SELECT * FROM items WHERE id = ?').get(Number(itemId));
  if (!source) return null;

  const space = withVectorCache(buildSpace(pool), pool);
  const results = [];
  for (const candidate of pool) {
    if (candidate.id === source.id) continue;
    if (candidate.owner_id === source.owner_id) continue;
    const { score, breakdown, reasons } = scoreMatch(source, candidate, space);
    results.push({ item: candidate, score, breakdown, reasons });
  }
  results.sort((a, b) => b.score - a.score);
  return { source, matches: results.slice(0, limit), total: results.length };
}

/**
 * 三方交换环搜索。
 * 边 x→y 表示"y 的主人想要 x"（即 x 可以流向 y 的主人）。
 * 环 a→b→c→a 表示：a 给 b 的主人，b 给 c 的主人，c 给 a 的主人。
 */
export function findChains(db, itemId, { limit = 6, branch = 6 } = {}) {
  const pool = loadPool(db);
  const byId = new Map(pool.map((it) => [it.id, it]));
  const source = byId.get(Number(itemId));
  if (!source) return null;

  const space = withVectorCache(buildSpace(pool), pool);
  const vectors = new Map(pool.map((it) => [it.id, space.vectorOf(it)]));

  // 预计算"主人想要"的相似度矩阵（边权）
  const edgeCache = new Map();
  const edgeScore = (fromItem, toItem) => {
    const key = `${fromItem.id}>${toItem.id}`;
    if (edgeCache.has(key)) return edgeCache.get(key);
    const want = String(toItem.expected_exchange || '');
    const value = want ? intentSimilarity(want, fromItem, space, vectors.get(fromItem.id)) : 0.25;
    edgeCache.set(key, value);
    return value;
  };

  const outgoing = new Map();
  for (const from of pool) {
    const edges = [];
    for (const to of pool) {
      if (to.id === from.id || to.owner_id === from.owner_id) continue;
      const w = edgeScore(from, to);
      if (w >= 0.12) edges.push({ item: to, weight: w });
    }
    edges.sort((a, b) => b.weight - a.weight);
    outgoing.set(from.id, edges.slice(0, branch));
  }

  const chains = [];
  const firstHops = outgoing.get(source.id) || [];
  for (const hop1 of firstHops) {
    if (hop1.item.owner_id === source.owner_id) continue;
    for (const hop2 of outgoing.get(hop1.item.id) || []) {
      if (hop2.item.owner_id === source.owner_id || hop2.item.owner_id === hop1.item.owner_id) continue;
      const closing = edgeScore(hop2.item, source); // source 的主人想要 hop2.item
      if (closing < 0.12) continue;

      const items = [source, hop1.item, hop2.item];
      const scores = [hop1.weight, hop2.weight, closing];
      const geo = Math.cbrt(scores.reduce((acc, s) => acc * Math.max(s, 0.05), 1));
      const values = items.map((it) => Number(it.est_value) || 0);
      const maxV = Math.max(...values, 1);
      const balance = 1 - (maxV - Math.min(...values)) / maxV;
      const trust = items.reduce((acc, it) => acc + (Number(it.owner_credit) || 60), 0) / items.length / 100;
      const score = Math.min(99, Math.round((0.6 * geo + 0.25 * balance + 0.15 * trust) * 1000) / 10);

      chains.push({
        items,
        score,
        stages: [
          { from: source, to: hop1.item, weight: round3(hop1.weight) },
          { from: hop1.item, to: hop2.item, weight: round3(hop2.weight) },
          { from: hop2.item, to: source, weight: round3(closing) },
        ],
        breakdown: {
          intent: round3(geo),
          balance: round3(clamp01(balance)),
          trust: round3(clamp01(trust)),
        },
      });
    }
  }

  const seen = new Set();
  const unique = chains.filter((c) => {
    const key = c.items.map((i) => i.id).sort((a, b) => a - b).join('-');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a, b) => b.score - a.score).slice(0, limit);

  return { source, chains: unique, searched: pool.length };
}

const round3 = (n) => Math.round(n * 1000) / 1000;

/** 校验一条给定的物品环是否真实成立（用于创建交换链时的复核） */
export function verifyChain(db, itemIds) {
  const pool = loadPool(db);
  const byId = new Map(pool.map((it) => [it.id, it]));
  const items = itemIds.map((id) => byId.get(Number(id)));
  if (items.some((it) => !it)) return { ok: false, reason: '存在不可交换的物品' };
  if (new Set(items.map((it) => it.owner_id)).size !== items.length) {
    return { ok: false, reason: '交换环需要来自不同邻居的物品' };
  }
  const space = withVectorCache(buildSpace(pool), pool);
  const edges = [];
  for (let i = 0; i < items.length; i += 1) {
    const from = items[i];
    const to = items[(i + 1) % items.length];
    const want = String(to.expected_exchange || '');
    const weight = want ? intentSimilarity(want, from, space, space.vectorOf(from)) : 0.25;
    if (weight < 0.1) return { ok: false, reason: '交换环中至少一方没有换入意愿' };
    edges.push({ from: from.id, to: to.id, weight: round3(weight) });
  }
  return { ok: true, items, edges };
}

