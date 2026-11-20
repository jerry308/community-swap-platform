import { Router } from 'express';
import { getDb, now } from '../db/index.js';
import { ApiError, asyncHandler, created, ok } from '../lib/http.js';
import { parse, schemas } from '../lib/validate.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { communityOut, itemOut } from '../services/serializers.js';

const router = Router();

/** 社区列表（注册页需要） */
router.get('/', asyncHandler(async (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT c.*,
           (SELECT COUNT(*) FROM users u WHERE u.community_id = c.id) AS member_count,
           (SELECT COUNT(*) FROM items i WHERE i.community_id = c.id AND i.status = 'available') AS item_count
      FROM communities c ORDER BY c.id`).all();
  return ok(res, rows.map(communityOut));
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const row = db.prepare(`
    SELECT c.*,
           (SELECT COUNT(*) FROM users u WHERE u.community_id = c.id) AS member_count,
           (SELECT COUNT(*) FROM items i WHERE i.community_id = c.id AND i.status = 'available') AS item_count
      FROM communities c WHERE c.id = ?`).get(id);
  if (!row) throw ApiError.notFound('社区不存在');
  const recent = db.prepare(`
    SELECT i.*, u.nickname AS owner_nickname, u.avatar AS owner_avatar,
           u.credit_score AS owner_credit, c.name AS community_name
      FROM items i JOIN users u ON u.id = i.owner_id
      LEFT JOIN communities c ON c.id = i.community_id
     WHERE i.community_id = ? AND i.status = 'available'
     ORDER BY i.created_at DESC LIMIT 8`).all(id);
  return ok(res, { community: communityOut(row), recentItems: recent.map((it) => itemOut(it, { viewerId: req.user?.id })) });
}));

/** 加入社区（邀请码） */
router.post('/join', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const inviteCode = String(req.body?.inviteCode || '').trim();
  if (!inviteCode) throw ApiError.badRequest('请填写社区邀请码');
  const community = db.prepare('SELECT * FROM communities WHERE invite_code = ?').get(inviteCode);
  if (!community) throw ApiError.notFound('邀请码无效');
  db.prepare('UPDATE users SET community_id = ? WHERE id = ?').run(community.id, req.user.id);
  return ok(res, { community: communityOut(community) });
}));

/** 新建社区（平台运营） */
router.post('/', requireRole('platform_admin'), asyncHandler(async (req, res) => {
  const db = getDb();
  const data = parse(schemas.createCommunity, req.body);
  if (db.prepare('SELECT id FROM communities WHERE invite_code = ?').get(data.inviteCode)) {
    throw ApiError.conflict('邀请码已被使用');
  }
  const result = db.prepare(`
    INSERT INTO communities (name, district, address, description, invite_code, created_at)
    VALUES (?, ?, ?, ?, ?, ?)`)
    .run(data.name, data.district, data.address, data.description, data.inviteCode, now());
  const row = db.prepare('SELECT * FROM communities WHERE id = ?').get(Number(result.lastInsertRowid));
  return created(res, communityOut(row));
}));

export default router;
