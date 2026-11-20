import { Router } from 'express';
import { getDb, now } from '../db/index.js';
import { ApiError, asyncHandler, ok } from '../lib/http.js';
import { parse, schemas } from '../lib/validate.js';
import { requireAuth } from '../middleware/auth.js';
import { itemOut, userOut } from '../services/serializers.js';
import { creditHistory } from '../services/credit.js';

const router = Router();

/** 邻居主页：资料 + 在架物品 + 收到的评价 */
router.get('/:id', asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const row = db.prepare(`
    SELECT u.*, c.name AS community_name FROM users u
      LEFT JOIN communities c ON c.id = u.community_id WHERE u.id = ?`).get(id);
  if (!row) throw ApiError.notFound('该邻居不存在');

  const items = db.prepare(`
    SELECT i.*, u.nickname AS owner_nickname, u.avatar AS owner_avatar,
           u.credit_score AS owner_credit, c.name AS community_name
      FROM items i JOIN users u ON u.id = i.owner_id
      LEFT JOIN communities c ON c.id = i.community_id
     WHERE i.owner_id = ? AND i.status = 'available'
     ORDER BY i.created_at DESC LIMIT 20`).all(id);

  const reviews = db.prepare(`
    SELECT r.*, u.nickname AS reviewer_nickname, u.avatar AS reviewer_avatar
      FROM reviews r JOIN users u ON u.id = r.reviewer_id
     WHERE r.reviewee_id = ? ORDER BY r.id DESC LIMIT 8`).all(id);

  const rating = db.prepare('SELECT AVG(rating) AS avg, COUNT(*) AS count FROM reviews WHERE reviewee_id = ?')
    .get(id);

  return ok(res, {
    user: userOut(row, { self: req.user?.id === id }),
    items: items.map((it) => itemOut(it, { viewerId: req.user?.id })),
    reviews: reviews.map((r) => ({
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      tags: JSON.parse(r.tags || '[]'),
      createdAt: r.created_at,
      reviewer: { id: r.reviewer_id, nickname: r.reviewer_nickname, avatar: r.reviewer_avatar },
    })),
    rating: { average: Math.round((rating.avg || 0) * 10) / 10, count: rating.count },
  });
}));

/** 修改我的资料 */
router.patch('/me/profile', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const data = parse(schemas.updateProfile, req.body);
  const fields = [];
  const values = [];
  for (const key of ['nickname', 'bio', 'avatar', 'phone', 'building', 'room']) {
    if (data[key] !== undefined) { fields.push(`${key} = ?`); values.push(data[key]); }
  }
  if (fields.length) {
    values.push(req.user.id);
    db.prepare(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`).run(...values);
  }
  const row = db.prepare(`
    SELECT u.*, c.name AS community_name FROM users u
      LEFT JOIN communities c ON c.id = u.community_id WHERE u.id = ?`).get(req.user.id);
  return ok(res, { user: userOut(row, { self: true }) });
}));

/** 我的信用流水 */
router.get('/me/credit', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const user = db.prepare('SELECT credit_score FROM users WHERE id = ?').get(req.user.id);
  const logs = creditHistory(db, req.user.id, 30);
  const summary = db.prepare(`
    SELECT COUNT(*) AS total,
           SUM(CASE WHEN change > 0 THEN change ELSE 0 END) AS gained,
           SUM(CASE WHEN change < 0 THEN change ELSE 0 END) AS lost
      FROM credit_logs WHERE user_id = ?`).get(req.user.id);
  return ok(res, { creditScore: user.credit_score, logs, summary });
}));

/** 我的通知 */
router.get('/me/notifications', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50')
    .all(req.user.id);
  const unread = db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0')
    .get(req.user.id).c;
  return ok(res, {
    unread,
    list: rows.map((r) => ({
      id: r.id, type: r.type, title: r.title, content: r.content,
      refType: r.ref_type, refId: r.ref_id, isRead: Boolean(r.is_read), createdAt: r.created_at,
    })),
  });
}));

router.post('/me/notifications/read', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.body?.id);
  if (id) {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(id, req.user.id);
  } else {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user.id);
  }
  return ok(res, { ok: true, at: now() });
}));

export default router;
