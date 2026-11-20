/** 信用分体系：所有加减分都落库（credit_logs），用户信用分由规则重算，可审计。 */
import { RULES } from '../config.js';
import { now } from '../db/index.js';

const { credit } = RULES;

export function clampCredit(value) {
  return Math.max(credit.min, Math.min(credit.max, Math.round(value)));
}

export function awardCredit(db, userId, change, reason, { refType = '', refId = null } = {}) {
  const row = db.prepare('SELECT credit_score FROM users WHERE id = ?').get(userId);
  if (!row) return null;
  const next = clampCredit(Number(row.credit_score) + Number(change));
  db.prepare('UPDATE users SET credit_score = ? WHERE id = ?').run(next, userId);
  db.prepare(`
    INSERT INTO credit_logs (user_id, change, reason, ref_type, ref_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(userId, Number(change), reason, refType, refId, now());
  return next;
}

export function creditHistory(db, userId, limit = 20) {
  return db.prepare(`
    SELECT * FROM credit_logs WHERE user_id = ? ORDER BY id DESC LIMIT ?
  `).all(userId, limit);
}

export function levelOf(score) {
  return RULES.levels.find((lv) => Number(score) >= lv.min) || RULES.levels[RULES.levels.length - 1];
}
