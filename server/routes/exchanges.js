import { Router } from 'express';
import { getDb, now, transaction } from '../db/index.js';
import { ApiError, asyncHandler, created, ok } from '../lib/http.js';
import { parse, schemas } from '../lib/validate.js';
import { requireAuth } from '../middleware/auth.js';
import { exchangeOut } from '../services/serializers.js';
import {
  EXCHANGE_SELECT, EXCHANGE_STATUS_LABELS, applyExchangeTransfer, notifyExchangeEvent, refreshItemStatus,
} from '../services/exchangeFlow.js';
import { RULES } from '../config.js';
import { awardCredit } from '../services/credit.js';
import { notify } from '../services/notify.js';

const router = Router();

function loadExchange(db, id, viewerId) {
  const row = db.prepare(`${EXCHANGE_SELECT} WHERE e.id = ?`).get(Number(id));
  if (!row) return null;
  const reviewed = viewerId
    ? Boolean(db.prepare('SELECT 1 FROM reviews WHERE exchange_id = ? AND reviewer_id = ?').get(id, viewerId))
    : false;
  return exchangeOut({ ...row, reviewed_by_me: reviewed }, viewerId);
}

function mustParticipant(row, userId) {
  if (row.requester_id !== userId && row.owner_id !== userId) {
    throw ApiError.forbidden('你不是这笔交换的参与者');
  }
}

/** 发起交换意向 */
router.post('/', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const data = parse(schemas.createExchange, req.body);

  const target = db.prepare('SELECT * FROM items WHERE id = ?').get(data.itemId);
  const offer = db.prepare('SELECT * FROM items WHERE id = ?').get(data.offeredItemId);
  if (!target || !offer) throw ApiError.notFound('物品不存在');
  if (target.owner_id === req.user.id) throw ApiError.badRequest('不能和自己交换物品');
  if (offer.owner_id !== req.user.id) throw ApiError.forbidden('只能用自己发布的物品发起交换');
  if (target.status !== 'available') throw ApiError.conflict('该物品当前不可交换');
  if (offer.status !== 'available') throw ApiError.conflict('你的这件物品当前不可交换');

  const dup = db.prepare(`
    SELECT id FROM exchange_requests
     WHERE item_id = ? AND offered_item_id = ? AND status IN ('pending', 'accepted')`).get(target.id, offer.id);
  if (dup) throw ApiError.conflict('你已就这对物品发起过交换，请勿重复提交');

  const ts = now();
  const result = db
    .prepare(`INSERT INTO exchange_requests
      (item_id, offered_item_id, requester_id, owner_id, message, meet_place, meet_time, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`)
    .run(target.id, offer.id, req.user.id, target.owner_id,
      data.message, data.meetPlace, data.meetTime, ts, ts);
  const id = Number(result.lastInsertRowid);

  notify(db, target.owner_id, {
    type: 'exchange',
    title: '收到新的交换意向',
    content: `${req.user.nickname} 想用「${offer.title}」交换你的「${target.title}」`,
    refType: 'exchange', refId: id,
  });
  return created(res, loadExchange(db, id, req.user.id));
}));

/** 我的交换单列表 */
router.get('/', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const role = req.query.role || 'all';
  const status = req.query.status;
  let sql = `${EXCHANGE_SELECT} WHERE (e.requester_id = ? OR e.owner_id = ?)`;
  const params = [req.user.id, req.user.id];
  if (role === 'requester') { sql = `${EXCHANGE_SELECT} WHERE e.requester_id = ?`; params.length = 1; }
  if (role === 'owner') { sql = `${EXCHANGE_SELECT} WHERE e.owner_id = ?`; params.length = 1; }
  if (status) { sql += ' AND e.status = ?'; params.push(status); }
  sql += ' ORDER BY e.created_at DESC';

  const rows = db.prepare(sql).all(...params);
  const reviewed = new Set(db.prepare('SELECT exchange_id FROM reviews WHERE reviewer_id = ?')
    .all(req.user.id).map((r) => r.exchange_id));
  return ok(res, rows.map((row) => exchangeOut({ ...row, reviewed_by_me: reviewed.has(row.id) }, req.user.id)));
}));

/** 交换单详情 */
router.get('/:id', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const exchange = loadExchange(db, req.params.id, req.user.id);
  if (!exchange) throw ApiError.notFound('交换单不存在');
  if (exchange.role === 'observer' && req.user.role === 'resident') {
    throw ApiError.forbidden('无权查看他人的交换单');
  }
  return ok(res, exchange);
}));

/** 接受交换意向（物品所有者） */
router.post('/:id/accept', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM exchange_requests WHERE id = ?').get(id);
  if (!row) throw ApiError.notFound('交换单不存在');
  if (row.owner_id !== req.user.id) throw ApiError.forbidden('只有物品所有者可以接受交换');
  if (row.status !== 'pending') throw ApiError.conflict(`当前状态为「${EXCHANGE_STATUS_LABELS[row.status]}」，无法接受`);

  const ts = now();
  transaction((conn) => {
    conn.prepare("UPDATE exchange_requests SET status = 'accepted', updated_at = ? WHERE id = ?").run(ts, id);
    refreshItemStatus(conn, row.item_id);
    refreshItemStatus(conn, row.offered_item_id);
  }, db);

  const updated = db.prepare('SELECT * FROM exchange_requests WHERE id = ?').get(id);
  notifyExchangeEvent(db, updated, {
    title: '交换意向已接受',
    content: `${req.user.nickname} 接受了交换，请约定时间地点完成交接`,
  });
  return ok(res, loadExchange(db, id, req.user.id));
}));

/** 拒绝交换意向 */
router.post('/:id/reject', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM exchange_requests WHERE id = ?').get(id);
  if (!row) throw ApiError.notFound('交换单不存在');
  if (row.owner_id !== req.user.id) throw ApiError.forbidden('只有物品所有者可以拒绝交换');
  if (row.status !== 'pending') throw ApiError.conflict('只有待确认的交换可以拒绝');

  db.prepare("UPDATE exchange_requests SET status = 'rejected', updated_at = ? WHERE id = ?").run(now(), id);
  notify(db, row.requester_id, {
    type: 'exchange',
    title: '交换意向被拒绝',
    content: '对方暂时没有交换意愿，可以再看看其他匹配结果',
    refType: 'exchange', refId: id,
  });
  return ok(res, loadExchange(db, id, req.user.id));
}));

/** 取消交换 */
router.post('/:id/cancel', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM exchange_requests WHERE id = ?').get(id);
  if (!row) throw ApiError.notFound('交换单不存在');
  mustParticipant(row, req.user.id);
  if (!['pending', 'accepted'].includes(row.status)) throw ApiError.conflict('当前状态不可取消');

  const ts = now();
  transaction((conn) => {
    conn.prepare("UPDATE exchange_requests SET status = 'cancelled', updated_at = ? WHERE id = ?").run(ts, id);
    refreshItemStatus(conn, row.item_id);
    refreshItemStatus(conn, row.offered_item_id);
  }, db);

  const other = row.requester_id === req.user.id ? row.owner_id : row.requester_id;
  notify(db, other, {
    type: 'exchange', title: '交换已取消',
    content: `${req.user.nickname} 取消了这次交换`, refType: 'exchange', refId: id,
  });
  return ok(res, loadExchange(db, id, req.user.id));
}));

/** 约定交接时间地点 */
router.post('/:id/schedule', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM exchange_requests WHERE id = ?').get(id);
  if (!row) throw ApiError.notFound('交换单不存在');
  mustParticipant(row, req.user.id);
  if (row.status !== 'accepted') throw ApiError.conflict('只有已接受的交换可以约定交接');
  const data = parse(schemas.schedule, req.body);
  if (!data.meetPlace && !data.meetTime) throw ApiError.badRequest('请至少填写交接地点或时间');

  db.prepare('UPDATE exchange_requests SET meet_place = ?, meet_time = ?, updated_at = ? WHERE id = ?')
    .run(data.meetPlace || row.meet_place, data.meetTime || row.meet_time, now(), id);

  const other = row.requester_id === req.user.id ? row.owner_id : row.requester_id;
  notify(db, other, {
    type: 'exchange', title: '交接安排已更新',
    content: `约定地点：${data.meetPlace || row.meet_place}；时间：${data.meetTime || row.meet_time}`,
    refType: 'exchange', refId: id,
  });
  return ok(res, loadExchange(db, id, req.user.id));
}));

/** 确认完成交接：双方均确认后自动交割 */
router.post('/:id/confirm', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM exchange_requests WHERE id = ?').get(id);
  if (!row) throw ApiError.notFound('交换单不存在');
  mustParticipant(row, req.user.id);
  if (row.status !== 'accepted') throw ApiError.conflict('只有已接受的交换可以确认完成');

  const isRequester = row.requester_id === req.user.id;
  if (isRequester && row.requester_confirmed) throw ApiError.conflict('你已确认过本次交接');
  if (!isRequester && row.owner_confirmed) throw ApiError.conflict('你已确认过本次交接');

  const column = isRequester ? 'requester_confirmed' : 'owner_confirmed';
  db.prepare(`UPDATE exchange_requests SET ${column} = 1, updated_at = ? WHERE id = ?`).run(now(), id);

  const fresh = db.prepare('SELECT * FROM exchange_requests WHERE id = ?').get(id);
  if (fresh.requester_confirmed && fresh.owner_confirmed) {
    transaction((conn) => {
      const ts = now();
      const current = conn.prepare('SELECT * FROM exchange_requests WHERE id = ?').get(id);
      applyExchangeTransfer(conn, current);
      conn.prepare("UPDATE exchange_requests SET status = 'completed', completed_at = ?, updated_at = ? WHERE id = ?")
        .run(ts, ts, id);
    }, db);
    notifyExchangeEvent(db, fresh, {
      title: '交换已完成 🎉',
      content: '双方已确认交接，别忘了给对方一个评价，让好邻居被看见',
    });
  } else {
    const other = isRequester ? row.owner_id : row.requester_id;
    notify(db, other, {
      type: 'exchange', title: '对方已确认交接',
      content: '请核实物品后点击"确认完成"，交换即告完成',
      refType: 'exchange', refId: id,
    });
  }
  return ok(res, loadExchange(db, id, req.user.id));
}));

/** 互评 */
router.post('/:id/review', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM exchange_requests WHERE id = ?').get(id);
  if (!row) throw ApiError.notFound('交换单不存在');
  mustParticipant(row, req.user.id);
  if (row.status !== 'completed') throw ApiError.conflict('交换完成后才能评价');
  if (db.prepare('SELECT 1 FROM reviews WHERE exchange_id = ? AND reviewer_id = ?').get(id, req.user.id)) {
    throw ApiError.conflict('你已经评价过这次交换');
  }
  const data = parse(schemas.review, req.body);
  const revieweeId = row.requester_id === req.user.id ? row.owner_id : row.requester_id;

  transaction((conn) => {
    conn.prepare(`INSERT INTO reviews (exchange_id, reviewer_id, reviewee_id, rating, comment, tags, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(id, req.user.id, revieweeId, data.rating, data.comment, JSON.stringify(data.tags), now());
    if (data.rating >= 4) {
      conn.prepare('UPDATE users SET good_review_count = good_review_count + 1 WHERE id = ?').run(revieweeId);
      awardCredit(conn, revieweeId, RULES.credit.reviewGood, '收到好评', { refType: 'review', refId: id });
    } else if (data.rating <= 2) {
      awardCredit(conn, revieweeId, RULES.credit.reviewBad, '收到差评', { refType: 'review', refId: id });
    }
  }, db);

  notify(db, revieweeId, {
    type: 'review', title: '收到一条新评价',
    content: `对方给出 ${data.rating} 星评价：${data.comment || '（无文字评价）'}`,
    refType: 'exchange', refId: id,
  });
  return created(res, { ok: true, rating: data.rating });
}));

export default router;
