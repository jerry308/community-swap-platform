import { Router } from 'express';
import { getDb, now } from '../db/index.js';
import { ApiError, asyncHandler, created, ok } from '../lib/http.js';
import { parse, schemas } from '../lib/validate.js';
import { requireAuth } from '../middleware/auth.js';
import { messageOut } from '../services/serializers.js';
import { notify } from '../services/notify.js';

const router = Router();

/** 与会话对方建立/复用会话（user_a_id < user_b_id 保证唯一索引生效） */
function ensureConversation(db, { itemId, userId, otherId }) {
  const [a, b] = userId < otherId ? [userId, otherId] : [otherId, userId];
  const existing = db.prepare(`
    SELECT * FROM conversations WHERE item_id IS ? AND user_a_id = ? AND user_b_id = ?`)
    .get(itemId ?? null, a, b);
  if (existing) return existing;
  const ts = now();
  const result = db.prepare(`
    INSERT INTO conversations (item_id, user_a_id, user_b_id, last_message_at, created_at)
    VALUES (?, ?, ?, ?, ?)`).run(itemId ?? null, a, b, ts, ts);
  return db.prepare('SELECT * FROM conversations WHERE id = ?').get(Number(result.lastInsertRowid));
}

router.get('/conversations', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT c.*,
           CASE WHEN c.user_a_id = ? THEN c.user_b_id ELSE c.user_a_id END AS other_id,
           (SELECT content FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_content,
           (SELECT created_at FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_at,
           (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_id != ? AND m.is_read = 0) AS unread
      FROM conversations c
     WHERE c.user_a_id = ? OR c.user_b_id = ?
     ORDER BY c.last_message_at DESC`).all(req.user.id, req.user.id, req.user.id, req.user.id);

  const data = rows.map((row) => {
    const other = db.prepare('SELECT id, nickname, avatar FROM users WHERE id = ?').get(row.other_id);
    const item = row.item_id
      ? db.prepare('SELECT id, title FROM items WHERE id = ?').get(row.item_id)
      : null;
    return {
      id: row.id,
      item,
      other: other || { id: row.other_id, nickname: '邻居', avatar: '' },
      lastMessage: row.last_content || '',
      lastAt: row.last_at || row.created_at,
      unread: row.unread,
    };
  });
  return ok(res, data);
}));

router.get('/conversations/:id/messages', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(id);
  if (!conv) throw ApiError.notFound('会话不存在');
  if (conv.user_a_id !== req.user.id && conv.user_b_id !== req.user.id) {
    throw ApiError.forbidden('无权查看该会话');
  }
  const after = Number(req.query.after) || 0;
  const rows = after
    ? db.prepare('SELECT * FROM messages WHERE conversation_id = ? AND id > ? ORDER BY id').all(id, after)
    : db.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 50').all(id).reverse();

  db.prepare('UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND sender_id != ?').run(id, req.user.id);
  return ok(res, rows.map(messageOut));
}));

router.post('/conversations/:id/read', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(id);
  if (!conv) throw ApiError.notFound('会话不存在');
  if (conv.user_a_id !== req.user.id && conv.user_b_id !== req.user.id) throw ApiError.forbidden('无权操作');
  db.prepare('UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND sender_id != ?').run(id, req.user.id);
  return ok(res, { ok: true });
}));

router.post('/messages', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const data = parse(schemas.sendMessage, req.body);
  if (data.toUserId === req.user.id) throw ApiError.badRequest('不能给自己发消息');

  let conversation = null;
  if (data.conversationId) {
    conversation = db.prepare('SELECT * FROM conversations WHERE id = ?').get(data.conversationId);
    if (!conversation) throw ApiError.notFound('会话不存在');
    if (conversation.user_a_id !== req.user.id && conversation.user_b_id !== req.user.id) {
      throw ApiError.forbidden('无权在该会话中发言');
    }
  } else {
    if (!data.toUserId) throw ApiError.badRequest('缺少接收人');
    const other = db.prepare('SELECT id FROM users WHERE id = ?').get(data.toUserId);
    if (!other) throw ApiError.notFound('接收人不存在');
    conversation = ensureConversation(db, {
      itemId: data.itemId ?? null,
      userId: req.user.id,
      otherId: data.toUserId,
    });
  }

  const ts = now();
  const result = db.prepare(`
    INSERT INTO messages (conversation_id, sender_id, content, type, is_read, created_at)
    VALUES (?, ?, ?, 'text', 0, ?)`).run(conversation.id, req.user.id, data.content, ts);
  db.prepare('UPDATE conversations SET last_message_at = ? WHERE id = ?').run(ts, conversation.id);

  const otherId = conversation.user_a_id === req.user.id ? conversation.user_b_id : conversation.user_a_id;
  notify(db, otherId, {
    type: 'message', title: '收到一条新消息',
    content: `${req.user.nickname}：${data.content.slice(0, 40)}`,
    refType: 'conversation', refId: conversation.id,
  });

  const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(Number(result.lastInsertRowid));
  return created(res, { message: messageOut(row), conversationId: conversation.id });
}));

export default router;
