import { Router } from 'express';
import { getDb, now } from '../db/index.js';
import { hashPassword, signToken, verifyPassword } from '../lib/auth.js';
import { ApiError, asyncHandler, ok } from '../lib/http.js';
import { parse, schemas } from '../lib/validate.js';
import { requireAuth } from '../middleware/auth.js';
import { userOut } from '../services/serializers.js';
import { notify } from '../services/notify.js';

const router = Router();

function loadUser(db, id) {
  return db.prepare(`
    SELECT u.*, c.name AS community_name
      FROM users u LEFT JOIN communities c ON c.id = u.community_id
     WHERE u.id = ?`).get(id);
}

/** 注册：需选择社区或填写邀请码，保证"邻里"这一核心前提 */
router.post('/register', asyncHandler(async (req, res) => {
  const data = parse(schemas.register, req.body);
  const db = getDb();

  if (db.prepare('SELECT id FROM users WHERE username = ?').get(data.username)) {
    throw ApiError.conflict('该用户名已被注册');
  }

  let community = null;
  if (data.inviteCode) {
    community = db.prepare('SELECT * FROM communities WHERE invite_code = ?').get(data.inviteCode);
  } else if (data.communityId) {
    community = db.prepare('SELECT * FROM communities WHERE id = ?').get(data.communityId);
  }
  if (!community) throw ApiError.badRequest('请选择所属社区，或填写有效的社区邀请码');

  const ts = now();
  const result = db.prepare(`
    INSERT INTO users (username, password_hash, nickname, avatar, phone, role, community_id,
                       building, room, bio, credit_score, created_at)
    VALUES (?, ?, ?, '', ?, 'resident', ?, ?, ?, '', 60, ?)
  `).run(
    data.username, hashPassword(data.password), data.nickname, data.phone || '',
    community.id, data.building || '', data.room || '', ts,
  );
  const userId = Number(result.lastInsertRowid);
  notify(db, userId, {
    type: 'system',
    title: '欢迎加入邻里换',
    content: `你已加入「${community.name}」社区，发布第一件闲置物品即可开始交换。`,
  });

  const user = loadUser(db, userId);
  const token = signToken({ sub: userId, role: user.role });
  return res.status(201).json({ data: { token, user: userOut(user, { self: true }) } });
}));

/** 登录 */
router.post('/login', asyncHandler(async (req, res) => {
  const { username, password } = parse(schemas.login, req.body);
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!row || !verifyPassword(password, row.password_hash)) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', '用户名或密码不正确');
  }
  if (row.status !== 'active') throw ApiError.forbidden('账号已被冻结，请联系社区管理员');
  db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now(), row.id);
  const user = loadUser(db, row.id);
  const token = signToken({ sub: row.id, role: row.role });
  return ok(res, { token, user: userOut(user, { self: true }) });
}));

/** 当前登录用户 */
router.get('/me', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const user = loadUser(db, req.user.id);
  const stat = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM items WHERE owner_id = ? AND status = 'available') AS availableItems,
      (SELECT COUNT(*) FROM exchange_requests WHERE (requester_id = ? OR owner_id = ?) AND status = 'completed') AS completedExchanges,
      (SELECT COUNT(*) FROM exchange_requests WHERE (requester_id = ? OR owner_id = ?) AND status IN ('pending','accepted')) AS activeExchanges,
      (SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0) AS unreadNotifications
  `).get(req.user.id, req.user.id, req.user.id, req.user.id, req.user.id, req.user.id);
  return ok(res, { user: userOut(user, { self: true }), stat });
}));

export default router;
