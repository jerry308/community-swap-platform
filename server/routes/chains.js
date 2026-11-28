import { Router } from 'express';
import { getDb, now, transaction } from '../db/index.js';
import { ApiError, asyncHandler, created, ok } from '../lib/http.js';
import { parse, schemas } from '../lib/validate.js';
import { requireAuth } from '../middleware/auth.js';
import { verifyChain } from '../services/matching.js';
import { itemOut } from '../services/serializers.js';
import { refreshItemStatus } from '../services/exchangeFlow.js';
import { RULES } from '../config.js';
import { awardCredit } from '../services/credit.js';
import { notifyMany } from '../services/notify.js';

const router = Router();

const CHAIN_SELECT = `
  SELECT sc.*, u.nickname AS initiator_nickname
    FROM swap_chains sc JOIN users u ON u.id = sc.initiator_id`;

function loadChain(db, id, viewerId) {
  const chain = db.prepare(`${CHAIN_SELECT} WHERE sc.id = ?`).get(Number(id));
  if (!chain) return null;
  const members = db.prepare(`
    SELECT cm.*, u.nickname, u.credit_score,
           gi.title AS give_title, gi.category AS give_category, gi.images AS give_images,
           ri.title AS receive_title, ri.category AS receive_category, ri.images AS receive_images
      FROM chain_members cm
      JOIN users u ON u.id = cm.user_id
      JOIN items gi ON gi.id = cm.give_item_id
      JOIN items ri ON ri.id = cm.receive_item_id
     WHERE cm.chain_id = ?
     ORDER BY cm.id`).all(chain.id);

  const parseImages = (raw) => {
    try { return JSON.parse(raw || '[]'); } catch { return []; }
  };

  return {
    id: chain.id,
    status: chain.status,
    memberItems: JSON.parse(chain.member_items || '[]'),
    initiator: { id: chain.initiator_id, nickname: chain.initiator_nickname },
    createdAt: chain.created_at,
    updatedAt: chain.updated_at,
    confirmedCount: members.filter((m) => m.confirmed).length,
    total: members.length,
    myConfirmed: members.find((m) => m.user_id === viewerId)?.confirmed === 1,
    members: members.map((m) => ({
      userId: m.user_id,
      nickname: m.nickname,
      creditScore: m.credit_score,
      confirmed: Boolean(m.confirmed),
      isMe: m.user_id === viewerId,
      give: { id: m.give_item_id, title: m.give_title, category: m.give_category, cover: parseImages(m.give_images)[0] || null },
      receive: { id: m.receive_item_id, title: m.receive_title, category: m.receive_category, cover: parseImages(m.receive_images)[0] || null },
    })),
  };
}

/** 发起三方交换环 */
router.post('/', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const data = parse(schemas.createChain, req.body);
  const verification = verifyChain(db, data.itemIds);
  if (!verification.ok) throw ApiError.badRequest(`交换环不成立：${verification.reason}`);

  const items = verification.items;
  if (!items.some((it) => it.owner_id === req.user.id)) {
    throw ApiError.forbidden('交换环中需要包含你本人的物品');
  }
  for (const item of items) {
    const busy = db.prepare(`
      SELECT 1 FROM exchange_requests WHERE (item_id = ? OR offered_item_id = ?) AND status IN ('pending','accepted')
      UNION ALL
      SELECT 1 FROM chain_members cm JOIN swap_chains sc ON sc.id = cm.chain_id
       WHERE (cm.give_item_id = ? OR cm.receive_item_id = ?) AND sc.status = 'pending'
      LIMIT 1`).get(item.id, item.id, item.id, item.id);
    if (busy) throw ApiError.conflict(`「${item.title}」正在其他交换流程中`);
  }

  const ts = now();
  const chainId = transaction((conn) => {
    const result = conn.prepare(`
      INSERT INTO swap_chains (initiator_id, member_items, status, created_at, updated_at)
      VALUES (?, ?, 'pending', ?, ?)`)
      .run(req.user.id, JSON.stringify(items.map((it) => it.id)), ts, ts);
    const id = Number(result.lastInsertRowid);

    items.forEach((item, index) => {
      const receive = items[(index - 1 + items.length) % items.length];
      conn.prepare(`
        INSERT INTO chain_members (chain_id, user_id, give_item_id, receive_item_id, confirmed)
        VALUES (?, ?, ?, ?, 0)`)
        .run(id, item.owner_id, item.id, receive.id);
    });
    items.forEach((it) => refreshItemStatus(conn, it.id));
    return id;
  }, db);

  notifyMany(db, items.map((it) => it.owner_id), {
    type: 'chain',
    title: '你被拉入一个三方交换环',
    content: `${req.user.nickname} 发起三方交换，涉及 ${items.length} 件物品，等待全体成员确认`,
    refType: 'chain', refId: chainId,
  });

  return created(res, loadChain(db, chainId, req.user.id));
}));

/** 我参与的交换环 */
router.get('/', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT DISTINCT sc.id FROM swap_chains sc
      JOIN chain_members cm ON cm.chain_id = sc.id
     WHERE cm.user_id = ? ORDER BY sc.id DESC`).all(req.user.id);
  return ok(res, rows.map((r) => loadChain(db, r.id, req.user.id)).filter(Boolean));
}));

/** 交换环详情 */
router.get('/:id', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const chain = loadChain(db, req.params.id, req.user.id);
  if (!chain) throw ApiError.notFound('交换环不存在');
  if (!chain.members.some((m) => m.isMe) && req.user.role === 'resident') {
    throw ApiError.forbidden('无权查看其他交换环');
  }
  return ok(res, chain);
}));

/** 确认参与：全体确认后一次性完成环内交割（原子事务） */
router.post('/:id/confirm', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const chainId = Number(req.params.id);
  const chain = db.prepare('SELECT * FROM swap_chains WHERE id = ?').get(chainId);
  if (!chain) throw ApiError.notFound('交换环不存在');
  if (chain.status !== 'pending') throw ApiError.conflict('该交换环不在进行中');

  const member = db.prepare('SELECT * FROM chain_members WHERE chain_id = ? AND user_id = ?')
    .get(chainId, req.user.id);
  if (!member) throw ApiError.forbidden('你不在这个交换环中');
  if (member.confirmed) throw ApiError.conflict('你已经确认过了');

  // 交割前复核所有权，防止中途被其他流程改变
  const members = db.prepare('SELECT * FROM chain_members WHERE chain_id = ?').all(chainId);
  for (const m of members) {
    const item = db.prepare('SELECT owner_id, status FROM items WHERE id = ?').get(m.give_item_id);
    if (!item || item.owner_id !== m.user_id) {
      throw ApiError.conflict('交换环中有物品所有权已变更，请重新发起');
    }
  }

  const allConfirmed = transaction((conn) => {
    const ts = now();
    conn.prepare('UPDATE chain_members SET confirmed = 1 WHERE id = ?').run(member.id);
    const updated = conn.prepare('SELECT * FROM chain_members WHERE chain_id = ?').all(chainId);
    if (!updated.every((m) => m.confirmed)) {
      conn.prepare('UPDATE swap_chains SET updated_at = ? WHERE id = ?').run(ts, chainId);
      return false;
    }

    // 环内交割：某人交出的物品，归"换入物品正是它"的环成员所有
    const receiverOfItem = new Map(updated.map((m) => [m.receive_item_id, m.user_id]));
    for (const m of updated) {
      const receiverId = receiverOfItem.get(m.give_item_id);
      if (!receiverId) throw ApiError.conflict('交换环数据不一致，请重新发起');
      const receiver = conn.prepare('SELECT id, community_id FROM users WHERE id = ?').get(receiverId);
      conn.prepare('UPDATE items SET owner_id = ?, community_id = ?, status = ?, updated_at = ? WHERE id = ?')
        .run(receiver.id, receiver.community_id, 'exchanged', ts, m.give_item_id);
      conn.prepare('UPDATE users SET exchange_count = exchange_count + 1 WHERE id = ?').run(m.user_id);
      awardCredit(conn, m.user_id, RULES.credit.tradeOk, '完成一次三方交换', { refType: 'chain', refId: chainId });
    }
    conn.prepare("UPDATE swap_chains SET status = 'completed', updated_at = ? WHERE id = ?").run(ts, chainId);
    return true;
  }, db);

  const latest = db.prepare('SELECT * FROM swap_chains WHERE id = ?').get(chainId);
  if (allConfirmed) {
    const participants = db.prepare('SELECT user_id FROM chain_members WHERE chain_id = ?').all(chainId);
    notifyMany(db, participants.map((p) => p.user_id), {
      type: 'chain', title: '三方交换已完成 🎉',
      content: '环内三件物品已完成交割，快去查看你的新物品吧',
      refType: 'chain', refId: chainId,
    });
  } else {
    const pending = db.prepare('SELECT user_id FROM chain_members WHERE chain_id = ? AND confirmed = 0').all(chainId);
    notifyMany(db, pending.map((p) => p.user_id), {
      type: 'chain', title: '交换环等待你的确认',
      content: `${req.user.nickname} 已确认，还差 ${pending.length} 人确认即可完成交割`,
      refType: 'chain', refId: chainId,
    });
  }
  return ok(res, { chain: loadChain(db, chainId, req.user.id), completed: latest.status === 'completed' });
}));

/** 取消交换环 */
router.post('/:id/cancel', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const chainId = Number(req.params.id);
  const chain = db.prepare('SELECT * FROM swap_chains WHERE id = ?').get(chainId);
  if (!chain) throw ApiError.notFound('交换环不存在');
  const member = db.prepare('SELECT 1 FROM chain_members WHERE chain_id = ? AND user_id = ?').get(chainId, req.user.id);
  if (!member && req.user.role === 'resident') throw ApiError.forbidden('你不在这个交换环中');
  if (chain.status !== 'pending') throw ApiError.conflict('该交换环已结束');

  transaction((conn) => {
    conn.prepare("UPDATE swap_chains SET status = 'cancelled', updated_at = ? WHERE id = ?").run(now(), chainId);
    const items = JSON.parse(chain.member_items || '[]');
    for (const itemId of items) refreshItemStatus(conn, itemId);
  }, db);

  return ok(res, { chain: loadChain(db, chainId, req.user.id) });
}));

export default router;
