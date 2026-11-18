import { now } from '../db/index.js';

/** 站内通知：交换意向、状态变更、审核结果等事件统一在此落库 */
export function notify(db, userId, { type = 'system', title, content = '', refType = '', refId = null }) {
  if (!userId) return null;
  const result = db.prepare(`
    INSERT INTO notifications (user_id, type, title, content, ref_type, ref_id, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?)
  `).run(userId, type, title, content, refType, refId, now());
  return Number(result.lastInsertRowid);
}

export function notifyMany(db, userIds, payload) {
  const unique = [...new Set(userIds.filter(Boolean))];
  return unique.map((id) => notify(db, id, payload));
}
