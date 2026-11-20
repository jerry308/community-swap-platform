import { Router } from 'express';
import { getDb, now } from '../db/index.js';
import { ApiError, asyncHandler, created, ok, paging } from '../lib/http.js';
import { parse, schemas } from '../lib/validate.js';
import { requireAuth } from '../middleware/auth.js';
import { itemOut } from '../services/serializers.js';
import { buildSpace, loadPool, safeTags } from '../services/matching.js';
import { guessCategory, moderateText, suggestTags } from '../services/tagger.js';
import { cosine, createVectorSpace } from '../services/text.js';
import { notify } from '../services/notify.js';

const router = Router();

const ITEM_SELECT = `
  SELECT i.*, u.nickname AS owner_nickname, u.avatar AS owner_avatar,
         u.credit_score AS owner_credit, u.community_id AS owner_community,
         c.name AS community_name
    FROM items i
    JOIN users u ON u.id = i.owner_id
    LEFT JOIN communities c ON c.id = i.community_id`;

export function getItemRow(db, id) {
  return db.prepare(`${ITEM_SELECT} WHERE i.id = ?`).get(Number(id));
}

function attachFavoriteFlag(db, rows, viewerId) {
  if (!viewerId || rows.length === 0) return new Set();
  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(',');
  const favorites = db.prepare(
    `SELECT item_id FROM favorites WHERE user_id = ? AND item_id IN (${placeholders})`,
  ).all(viewerId, ...ids);
  return new Set(favorites.map((f) => f.item_id));
}

/**
 * 物品列表：关键词检索采用向量空间余弦相似度排序，
 * 兼顾"搜索相关性"与"社区热度"，结果稳定可解释。
 */
router.get('/', asyncHandler(async (req, res) => {
  const db = getDb();
  const q = parse(schemas.itemQuery, req.query);
  const { page, pageSize, offset } = paging(req.query, 12);

  const rows = db.prepare(ITEM_SELECT).all();
  let list = rows;

  if (q.status) {
    list = list.filter((it) => it.status === q.status);
  } else {
    list = list.filter((it) => it.status === 'available');
  }
  if (q.category) list = list.filter((it) => it.category === q.category);
  if (q.communityId) list = list.filter((it) => it.community_id === q.communityId);
  if (q.ownerId) list = list.filter((it) => it.owner_id === q.ownerId);
  if (q.minValue != null) list = list.filter((it) => it.est_value >= q.minValue);
  if (q.maxValue != null) list = list.filter((it) => it.est_value <= q.maxValue);

  if (q.q) {
    const space = createVectorSpace(list.map((it) => `${it.title} ${it.description} ${safeTags(it).join(' ')}`));
    const query = space.embed(q.q);
    list = list
      .map((it) => ({
        row: it,
        sim: cosine(query, space.embed(`${it.title} ${it.description} ${safeTags(it).join(' ')}`)),
      }))
      .filter((x) => x.sim > 0.05 || x.row.title.includes(q.q))
      .sort((a, b) => b.sim - a.sim)
      .map((x) => x.row);
  } else if (q.sort === 'hot') {
    list = [...list].sort((a, b) => (b.view_count + b.want_count * 3) - (a.view_count + a.want_count * 3));
  } else {
    list = [...list].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  }

  const total = list.length;
  const pageRows = list.slice(offset, offset + pageSize);
  const favoriteIds = attachFavoriteFlag(db, pageRows, req.user?.id);

  return ok(res, pageRows.map((row) => ({
    ...itemOut(row, { viewerId: req.user?.id }),
    favorited: favoriteIds.has(row.id),
  })), { page, pageSize, total, totalPages: Math.ceil(total / pageSize) });
}));

/** 我发布的物品（含已下架、已交换） */
router.get('/mine', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const rows = db.prepare(`${ITEM_SELECT} WHERE i.owner_id = ? ORDER BY i.created_at DESC`).all(req.user.id);
  return ok(res, rows.map((row) => itemOut(row, { viewerId: req.user.id })));
}));

/** 我收藏的物品 */
router.get('/mine/favorites', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT i.*, u.nickname AS owner_nickname, u.avatar AS owner_avatar,
           u.credit_score AS owner_credit, c.name AS community_name
      FROM favorites f
      JOIN items i ON i.id = f.item_id
      JOIN users u ON u.id = i.owner_id
      LEFT JOIN communities c ON c.id = i.community_id
     WHERE f.user_id = ?
     ORDER BY f.created_at DESC`).all(req.user.id);
  return ok(res, rows.map((row) => ({ ...itemOut(row, { viewerId: req.user.id }), favorited: true })));
}));

/** 物品详情：附带相似物品与"我对该物品的交换状态" */
router.get('/:id', asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const row = getItemRow(db, id);
  if (!row) throw ApiError.notFound('该物品不存在或已被移除');

  db.prepare('UPDATE items SET view_count = view_count + 1 WHERE id = ?').run(id);
  row.view_count += 1;

  const pool = loadPool(db);
  const space = buildSpace(pool);
  const selfVector = space.embedItem(row);
  const similar = pool
    .filter((it) => it.id !== row.id && it.category === row.category)
    .map((it) => ({ it, sim: cosine(selfVector, space.embedItem(it)) }))
    .sort((a, b) => b.sim - a.sim)
    .slice(0, 4)
    .map(({ it }) => itemOut(it, { viewerId: req.user?.id }));

  let myRequest = null;
  let favorited = false;
  if (req.user) {
    myRequest = db.prepare(`
      SELECT * FROM exchange_requests
       WHERE requester_id = ? AND item_id = ? AND status IN ('pending', 'accepted')
       ORDER BY id DESC LIMIT 1`).get(req.user.id, id) || null;
    favorited = Boolean(db.prepare('SELECT 1 FROM favorites WHERE user_id = ? AND item_id = ?')
      .get(req.user.id, id));
  }

  return ok(res, {
    item: itemOut(row, { viewerId: req.user?.id }),
    similar,
    myRequest,
    favorited,
    isMine: req.user?.id === row.owner_id,
  });
}));

/** 发布闲置 */
router.post('/', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const data = parse(schemas.createItem, req.body);
  const ts = now();

  const moderation = moderateText(data.title, data.description);
  const category = data.category || guessCategory(data.title, data.description);
  const tags = data.tags.length ? data.tags : suggestTags(data.title, data.description, category);
  const status = moderation.flagged ? 'pending_review' : 'available';

  const result = db.prepare(`
    INSERT INTO items (owner_id, community_id, title, description, category, condition_level,
                       trade_mode, expected_exchange, tags, images, est_value, status,
                       view_count, want_count, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)
  `).run(
    req.user.id, req.user.community_id, data.title, data.description, category,
    data.conditionLevel, data.tradeMode, data.expectedExchange,
    JSON.stringify(tags), JSON.stringify(data.images), data.estValue, status, ts, ts,
  );
  const itemId = Number(result.lastInsertRowid);

  if (moderation.flagged) {
    notify(db, req.user.id, {
      type: 'audit',
      title: '物品已提交人工审核',
      content: `「${data.title}」因${moderation.reason}进入审核队列，审核通过后将自动上架。`,
      refType: 'item', refId: itemId,
    });
  }
  const row = getItemRow(db, itemId);
  return created(res, {
    item: itemOut(row, { viewerId: req.user.id }),
    autoTags: data.tags.length ? [] : tags,
    moderation,
  });
}));

/** 编辑物品 */
router.patch('/:id', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
  if (!row) throw ApiError.notFound('该物品不存在');
  if (row.owner_id !== req.user.id && req.user.role !== 'platform_admin') {
    throw ApiError.forbidden('只能编辑自己发布的物品');
  }
  const data = parse(schemas.updateItem, req.body);

  if ((data.title || data.description) && row.status !== 'pending_review') {
    const moderation = moderateText(data.title ?? row.title, data.description ?? row.description);
    if (moderation.flagged) {
      db.prepare("UPDATE items SET status = 'pending_review', updated_at = ? WHERE id = ?").run(now(), id);
      notify(db, row.owner_id, {
        type: 'audit',
        title: '修改内容需重新审核',
        content: `「${data.title ?? row.title}」因${moderation.reason}需人工复核。`,
        refType: 'item', refId: id,
      });
    }
  }

  const fields = [];
  const values = [];
  const mapping = {
    title: 'title', description: 'description', category: 'category',
    conditionLevel: 'condition_level', tradeMode: 'trade_mode',
    expectedExchange: 'expected_exchange', estValue: 'est_value', status: 'status',
  };
  for (const [key, column] of Object.entries(mapping)) {
    if (data[key] !== undefined) { fields.push(`${column} = ?`); values.push(data[key]); }
  }
  if (data.tags !== undefined) {
    fields.push('tags = ?');
    values.push(JSON.stringify(data.tags.length ? data.tags : suggestTags(
      data.title ?? row.title, data.description ?? row.description, data.category ?? row.category,
    )));
  }
  if (data.images !== undefined) { fields.push('images = ?'); values.push(JSON.stringify(data.images)); }

  if (fields.length) {
    fields.push('updated_at = ?');
    values.push(now(), id);
    db.prepare(`UPDATE items SET ${fields.join(', ')} WHERE id = ?`).run(...values);
  }
  return ok(res, { item: itemOut(getItemRow(db, id), { viewerId: req.user.id }) });
}));

/** 下架（软删除，保留历史交换记录） */
router.delete('/:id', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
  if (!row) throw ApiError.notFound('该物品不存在');
  if (row.owner_id !== req.user.id && req.user.role !== 'platform_admin') {
    throw ApiError.forbidden('只能下架自己发布的物品');
  }
  const active = db.prepare(`
    SELECT id FROM exchange_requests
     WHERE (item_id = ? OR offered_item_id = ?) AND status IN ('pending', 'accepted')
     LIMIT 1`).get(id, id);
  if (active) throw ApiError.conflict('该物品存在进行中的交换单，请先处理交换流程');
  db.prepare("UPDATE items SET status = 'offline', updated_at = ? WHERE id = ?").run(now(), id);
  return ok(res, { id, status: 'offline' });
}));

/** 收藏 / 取消收藏 */
router.post('/:id/favorite', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const item = db.prepare('SELECT id FROM items WHERE id = ?').get(id);
  if (!item) throw ApiError.notFound('该物品不存在');
  const exists = db.prepare('SELECT id FROM favorites WHERE user_id = ? AND item_id = ?').get(req.user.id, id);
  if (exists) {
    db.prepare('DELETE FROM favorites WHERE id = ?').run(exists.id);
    db.prepare('UPDATE items SET want_count = MAX(want_count - 1, 0) WHERE id = ?').run(id);
    return ok(res, { favorited: false });
  }
  db.prepare('INSERT INTO favorites (user_id, item_id, created_at) VALUES (?, ?, ?)')
    .run(req.user.id, id, now());
  db.prepare('UPDATE items SET want_count = want_count + 1 WHERE id = ?').run(id);
  return ok(res, { favorited: true });
}));

/** 举报物品 */
router.post('/:id/report', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const item = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
  if (!item) throw ApiError.notFound('该物品不存在');
  const data = parse(schemas.createReport, { ...req.body, targetType: 'item', targetId: id });
  if (item.owner_id === req.user.id) throw ApiError.badRequest('不能举报自己发布的物品');

  db.prepare(`
    INSERT INTO reports (reporter_id, target_type, target_id, reason, detail, status, created_at)
    VALUES (?, 'item', ?, ?, ?, 'pending', ?)
  `).run(req.user.id, id, data.reason, data.detail, now());

  const admins = db.prepare("SELECT id FROM users WHERE role IN ('community_admin','platform_admin')").all();
  for (const admin of admins) {
    notify(db, admin.id, {
      type: 'report',
      title: '新的物品举报待处理',
      content: `物品 #${id}「${item.title}」被举报：${data.reason}`,
      refType: 'item', refId: id,
    });
  }
  return created(res, { reported: true });
}));

export default router;
