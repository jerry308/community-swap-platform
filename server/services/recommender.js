/**
 * 个性化推荐：内容偏好向量 + 社区邻近 + 信用 + 时效 + 热度 的加权融合。
 * 冷启动（新用户无任何期望描述）时自动降级为"社区热门 + 新鲜上架"。
 */
import { cosine, tokenize, termFrequency, buildIdf, toVector } from './text.js';
import { buildSpace, loadPool, safeTags } from './matching.js';

const DAY = 86400000;
const ageDays = (iso) => {
  const t = Date.parse(iso || '');
  return Number.isFinite(t) ? Math.max(0, (Date.now() - t) / DAY) : 30;
};

export function recommendForUser(db, userId, { limit = 12 } = {}) {
  const pool = loadPool(db);
  const mine = pool.filter((it) => it.owner_id === userId);
  const history = db.prepare(`
    SELECT i.category, COUNT(*) AS c
      FROM exchange_requests e
      JOIN items i ON i.id = e.item_id
     WHERE (e.requester_id = ? OR e.owner_id = ?)
     GROUP BY i.category
  `).all(userId, userId);
  const favorites = db.prepare(`
    SELECT i.category, i.title, i.description, i.tags
      FROM favorites f JOIN items i ON i.id = f.item_id
     WHERE f.user_id = ?
  `).all(userId);

  const space = buildSpace(pool);
  const idf = space.idf;

  // —— 构建用户偏好文本：本人所有物品的"期望交换" + 收藏物品内容 + 历史成交类别
  const wantText = mine.map((it) => it.expected_exchange).filter(Boolean).join(' ');
  const favText = favorites.map((it) => `${it.title} ${it.description || ''} ${safeTags(it).join(' ')}`).join(' ');
  const historyCats = new Set(history.sort((a, b) => b.c - a.c).slice(0, 3).map((h) => h.category));
  const preferenceText = `${wantText} ${favText}`;
  const preferenceVector = preferenceText.trim()
    ? toVector(termFrequency([
      ...tokenize(preferenceText),
      ...[...historyCats].map((c) => `#cat:${c}`),
    ]), idf)
    : null;

  const communities = new Map(
    db.prepare('SELECT id, name FROM communities').all().map((c) => [c.id, c.name]),
  );

  const scored = pool
    .filter((it) => it.owner_id !== userId)
    .map((item) => {
      const vector = space.embedItem(item);
      const content = preferenceVector ? cosine(preferenceVector, vector) : 0;
      const trust = Math.min(1, (Number(item.owner_credit) || 60) / 100);
      const proximity = item.community_id && mine.some((m) => m.community_id === item.community_id) ? 1 : 0.55;
      const freshness = Math.exp(-ageDays(item.created_at) / 30);
      const popularity = Math.min(1, (Number(item.view_count) + Number(item.want_count) * 3) / 60);
      const categoryAffinity = historyCats.has(item.category) ? 0.12 : 0;

      const score = 100 * (0.42 * content + 0.14 * trust + 0.12 * proximity
        + 0.14 * freshness + 0.10 * popularity + categoryAffinity);
      const reasons = [];
      if (content >= 0.5) reasons.push('与你的换物偏好高度相关');
      else if (content >= 0.25) reasons.push('可能符合你的兴趣');
      if (proximity === 1) reasons.push('同社区邻居发布');
      if (historyCats.has(item.category)) reasons.push('你经常浏览此类物品');
      if (freshness > 0.8) reasons.push('刚刚上架');
      if (reasons.length === 0) reasons.push('社区人气闲置');

      return { item, score: Math.min(99, Math.round(score * 10) / 10), reasons, coldStart: !preferenceVector };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return {
    coldStart: !preferenceVector,
    items: scored,
    profile: {
      wants: mine.length,
      favorites: favorites.length,
      interestedCategories: [...historyCats],
      community: mine[0] ? communities.get(mine[0].community_id) || null : null,
    },
  };
}
