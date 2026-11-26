/** 交换流程公共逻辑：状态机、物品占用状态重算、所有权交割 */
import { now } from '../db/index.js';
import { RULES } from '../config.js';
import { awardCredit } from './credit.js';
import { notify } from './notify.js';

export const EXCHANGE_SELECT = `
  SELECT e.*,
         ti.title AS target_title, ti.category AS target_category, ti.images AS target_images,
         ti.est_value AS target_value, ti.status AS target_status,
         oi.title AS offer_title, oi.category AS offer_category, oi.images AS offer_images,
         oi.est_value AS offer_value, oi.status AS offer_status,
         ru.nickname AS requester_nickname, ru.credit_score AS requester_credit,
         ou.nickname AS owner_nickname, ou.credit_score AS owner_credit
    FROM exchange_requests e
    JOIN items ti ON ti.id = e.item_id
    JOIN items oi ON oi.id = e.offered_item_id
    JOIN users ru ON ru.id = e.requester_id
    JOIN users ou ON ou.id = e.owner_id`;

export const EXCHANGE_STATUS_LABELS = {
  pending: '待对方确认', accepted: '已接受，待交接', completed: '已完成',
  rejected: '已拒绝', cancelled: '已取消',
};

/**
 * 物品占用状态重算：
 * 已完成的交换优先；其次被"已接受"的交换或"进行中的交换环"占用则为 reserved；
 * 否则回到 available。已下架物品不参与重算。
 */
export function refreshItemStatus(db, itemId) {
  const row = db.prepare('SELECT status FROM items WHERE id = ?').get(itemId);
  if (!row || row.status === 'offline' || row.status === 'pending_review') return;

  const done = db.prepare(`
    SELECT 1 FROM exchange_requests
     WHERE (item_id = ? OR offered_item_id = ?) AND status = 'completed' LIMIT 1`).get(itemId, itemId);
  const active = db.prepare(`
    SELECT 1 FROM exchange_requests
     WHERE (item_id = ? OR offered_item_id = ?) AND status = 'accepted' LIMIT 1`).get(itemId, itemId);
  const chained = db.prepare(`
    SELECT 1 FROM chain_members cm JOIN swap_chains sc ON sc.id = cm.chain_id
     WHERE (cm.give_item_id = ? OR cm.receive_item_id = ?) AND sc.status = 'pending' LIMIT 1`)
    .get(itemId, itemId);

  const next = done ? 'exchanged' : (active || chained) ? 'reserved' : 'available';
  db.prepare('UPDATE items SET status = ?, updated_at = ? WHERE id = ?').run(next, now(), itemId);
}

/** 完成交割：交换双方物品所有权互换，信用分与成交数同步累加 */
export function applyExchangeTransfer(db, exchangeRow) {
  const target = db.prepare('SELECT * FROM items WHERE id = ?').get(exchangeRow.item_id);
  const offer = db.prepare('SELECT * FROM items WHERE id = ?').get(exchangeRow.offered_item_id);
  const requester = db.prepare('SELECT * FROM users WHERE id = ?').get(exchangeRow.requester_id);
  const owner = db.prepare('SELECT * FROM users WHERE id = ?').get(exchangeRow.owner_id);
  const ts = now();

  db.prepare('UPDATE items SET owner_id = ?, community_id = ?, status = ?, updated_at = ? WHERE id = ?')
    .run(requester.id, requester.community_id, 'exchanged', ts, target.id);
  db.prepare('UPDATE items SET owner_id = ?, community_id = ?, status = ?, updated_at = ? WHERE id = ?')
    .run(owner.id, owner.community_id, 'exchanged', ts, offer.id);

  for (const user of [requester, owner]) {
    db.prepare('UPDATE users SET exchange_count = exchange_count + 1 WHERE id = ?').run(user.id);
    awardCredit(db, user.id, RULES.credit.tradeOk, '完成一次闲置交换', { refType: 'exchange', refId: exchangeRow.id });
  }
  return { target, offer, requester, owner };
}

export function notifyExchangeEvent(db, row, { title, content, type = 'exchange' }) {
  for (const userId of [row.requester_id, row.owner_id]) {
    notify(db, userId, { type, title, content, refType: 'exchange', refId: row.id });
  }
}
