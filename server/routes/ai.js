import { Router } from 'express';
import { getDb } from '../db/index.js';
import { asyncHandler, ok } from '../lib/http.js';
import { requireAuth } from '../middleware/auth.js';
import { buildSpace, findChains, findMatches, loadPool } from '../services/matching.js';
import { recommendForUser } from '../services/recommender.js';
import { parseIntent, explainIntent } from '../services/nlp.js';
import { itemOut } from '../services/serializers.js';
import { suggestTags, guessCategory } from '../services/tagger.js';
import { cosine } from '../services/text.js';

const router = Router();

/** 我的一件物品 ↔ 可交换的物品（双向匹配） */
router.get('/matches/:itemId', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const result = findMatches(db, req.params.itemId);
  if (!result) return res.status(404).json({ error: { code: 'NOT_FOUND', message: '物品不存在' } });
  const mine = result.source.owner_id === req.user.id;
  return ok(res, {
    source: itemOut(result.source, { viewerId: req.user.id }),
    mine,
    matches: result.matches.map((m) => ({
      ...itemOut(m.item, { viewerId: req.user.id }),
      matchScore: m.score,
      breakdown: m.breakdown,
      reasons: m.reasons,
    })),
    total: result.total,
  });
}));

/** 三方交换环推荐 */
router.get('/chains/:itemId', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const result = findChains(db, req.params.itemId);
  if (!result) return res.status(404).json({ error: { code: 'NOT_FOUND', message: '物品不存在' } });
  return ok(res, {
    source: itemOut(result.source, { viewerId: req.user.id }),
    chains: result.chains.map((c) => ({
      score: c.score,
      breakdown: c.breakdown,
      items: c.items.map((it) => itemOut(it, { viewerId: req.user.id })),
      stages: c.stages.map((s) => ({ fromId: s.from.id, toId: s.to.id, weight: s.weight })),
    })),
    searched: result.searched,
  });
}));

/** 个性化推荐 */
router.get('/recommendations', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const result = recommendForUser(db, req.user.id, { limit: Number(req.query.limit) || 8 });
  return ok(res, {
    coldStart: result.coldStart,
    profile: result.profile,
    items: result.items.map((x) => ({
      ...itemOut(x.item, { viewerId: req.user.id }),
      matchScore: x.score,
      reasons: x.reasons,
    })),
  });
}));

/** 自然语言找物：解析意图 → 向量检索 → 返回解释 */
router.get('/search', asyncHandler(async (req, res) => {
  const q = String(req.query.q || '').trim();
  const intent = parseIntent(q);
  const explanation = explainIntent(intent);
  if (!q) return ok(res, { intent, explanation, items: [], suggestions: [] });

  const db = getDb();
  const pool = loadPool(db);
  const space = buildSpace(pool);

  const wantText = intent.want.text || intent.keywords.join(' ');
  const wantVector = wantText ? space.embed(wantText) : null;

  const scored = pool.map((item) => {
    const vector = space.embedItem(item);
    let sim = wantVector ? cosine(wantVector, vector) : 0;
    if (intent.want.category && item.category === intent.want.category) sim += 0.25;
    if (wantText && item.title.includes(wantText)) sim += 0.2;
    return { item, sim };
  })
    .filter((x) => x.sim > 0.08)
    .sort((a, b) => b.sim - a.sim)
    .slice(0, 24);

  const communities = db.prepare('SELECT id, name FROM communities').all();
  const communityFilter = intent.community
    ? communities.find((c) => c.name.includes(intent.community) || intent.community.includes(c.name))
    : null;

  let items = scored
    .filter((x) => !communityFilter || x.item.community_id === communityFilter.id)
    .map((x) => ({
      ...itemOut(x.item, { viewerId: req.user?.id }),
      matchScore: Math.min(99, Math.round(x.sim * 100)),
      reasons: [intent.want.category && x.item.category === intent.want.category ? '类别与你的需求一致' : '描述语义接近'],
    }));

  // 若我手上有"想送出"的物品，顺带给出可以用什么去换
  const suggestions = [];
  if (intent.give.text && req.user) {
    const mine = db.prepare('SELECT * FROM items WHERE owner_id = ? AND status = ?').all(req.user.id, 'available');
    const giveVector = space.embed(intent.give.text);
    for (const item of mine) {
      const sim = cosine(giveVector, space.embedItem(item));
      if (sim > 0.2) suggestions.push({ item: itemOut(item, { viewerId: req.user.id }), matchScore: Math.round(sim * 100) });
    }
    suggestions.sort((a, b) => b.matchScore - a.matchScore);
  }

  return ok(res, {
    intent,
    explanation,
    items: items.slice(0, 12),
    suggestions: suggestions.slice(0, 3),
    communityMatched: communityFilter?.name || null,
  });
}));

/** 发布辅助：根据标题/描述智能推荐标签与类别 */
router.get('/tags', asyncHandler(async (req, res) => {
  const title = String(req.query.title || '').slice(0, 80);
  const description = String(req.query.description || '').slice(0, 500);
  const guessed = guessCategory(title, description);
  const selected = String(req.query.category || '');
  // 用途：类别由标题/描述推断；tags 以推断类别优先，便于"空标题"时也能给建议
  const category = guessed || selected || 'other';
  return ok(res, { tags: suggestTags(title, description, category), category, guessed });
}));

export default router;
