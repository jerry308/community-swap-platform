import { Router } from 'express';
import { getDb, now } from '../db/index.js';
import { ApiError, asyncHandler, ok } from '../lib/http.js';
import { parse, schemas } from '../lib/validate.js';
import { requireRole } from '../middleware/auth.js';
import { itemOut, userOut } from '../services/serializers.js';
import { notify } from '../services/notify.js';
import { awardCredit } from '../services/credit.js';
import { RULES } from '../config.js';

const router = Router();
router.use(requireRole('community_admin', 'platform_admin'));

/** 运营看板数据 */
router.get('/stats', asyncHandler(async (req, res) => {
  const db = getDb();
  const one = (sql, ...params) => db.prepare(sql).get(...params)?.c || 0;

  const itemsByStatus = db.prepare('SELECT status, COUNT(*) AS c FROM items GROUP BY status').all();
  const exchangesByStatus = db.prepare('SELECT status, COUNT(*) AS c FROM exchange_requests GROUP BY status').all();
  const totalExchanges = exchangesByStatus.reduce((acc, x) => acc + x.c, 0);
  const completed = exchangesByStatus.find((x) => x.status === 'completed')?.c || 0;

  const categories = db.prepare(`
    SELECT category, COUNT(*) AS c FROM items GROUP BY category ORDER BY c DESC`).all();
  const weekly = db.prepare(`
    SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS c
      FROM items WHERE created_at >= date('now', '-7 days')
     GROUP BY day ORDER BY day`).all();

  const creditBuckets = [
    { label: '90-100 金牌', min: 90, max: 100 },
    { label: '75-89 银牌', min: 75, max: 89 },
    { label: '60-74 普通', min: 60, max: 74 },
    { label: '0-59 观察期', min: 0, max: 59 },
  ].map((b) => ({
    label: b.label,
    count: one('SELECT COUNT(*) AS c FROM users WHERE credit_score BETWEEN ? AND ?', b.min, b.max),
  }));

  return ok(res, {
    overview: {
      users: one('SELECT COUNT(*) AS c FROM users'),
      communities: one('SELECT COUNT(*) AS c FROM communities'),
      items: one('SELECT COUNT(*) AS c FROM items'),
      availableItems: one("SELECT COUNT(*) AS c FROM items WHERE status = 'available'"),
      pendingReview: one("SELECT COUNT(*) AS c FROM items WHERE status = 'pending_review'"),
      exchanges: totalExchanges,
      completedExchanges: completed,
      completionRate: totalExchanges ? Math.round((completed / totalExchanges) * 1000) / 10 : 0,
      pendingReports: one("SELECT COUNT(*) AS c FROM reports WHERE status = 'pending'"),
      activeChains: one("SELECT COUNT(*) AS c FROM swap_chains WHERE status = 'pending'"),
    },
    itemsByStatus,
    exchangesByStatus,
    categories,
    weekly,
    creditBuckets,
  });
}));

/** 待审核 / 全部物品 */
router.get('/items', asyncHandler(async (req, res) => {
  const db = getDb();
  const status = req.query.status;
  const sql = `
    SELECT i.*, u.nickname AS owner_nickname, u.avatar AS owner_avatar,
           u.credit_score AS owner_credit, c.name AS community_name
      FROM items i JOIN users u ON u.id = i.owner_id
      LEFT JOIN communities c ON c.id = i.community_id
     ${status ? 'WHERE i.status = ?' : ''}
     ORDER BY i.created_at DESC LIMIT 100`;
  const rows = status ? db.prepare(sql).all(status) : db.prepare(sql).all();
  return ok(res, rows.map((row) => itemOut(row, { viewerId: req.user.id })));
}));

/** 审核物品 */
router.patch('/items/:id', asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const item = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
  if (!item) throw ApiError.notFound('物品不存在');
  const data = parse(schemas.auditItem, req.body);
  db.prepare('UPDATE items SET status = ?, updated_at = ? WHERE id = ?').run(data.status, now(), id);

  const label = data.status === 'available' ? '已通过审核，物品已上架' : '未通过审核，已下架';
  notify(db, item.owner_id, {
    type: 'audit',
    title: `物品审核${data.status === 'available' ? '通过' : '未通过'}`,
    content: `「${item.title}」${label}${data.note ? `。审核意见：${data.note}` : ''}`,
    refType: 'item', refId: id,
  });
  return ok(res, { id, status: data.status });
}));

/** 举报列表 */
router.get('/reports', asyncHandler(async (req, res) => {
  const db = getDb();
  const status = req.query.status || 'pending';
  const rows = db.prepare(`
    SELECT r.*, u.nickname AS reporter_nickname
      FROM reports r JOIN users u ON u.id = r.reporter_id
     ${status === 'all' ? '' : 'WHERE r.status = ?'}
     ORDER BY r.id DESC LIMIT 100`).all(...(status === 'all' ? [] : [status]));

  const data = rows.map((r) => {
    let target = null;
    if (r.target_type === 'item') {
      const item = db.prepare(`SELECT i.*, u.nickname AS owner_nickname, u.avatar AS owner_avatar,
                                      u.credit_score AS owner_credit, c.name AS community_name
                                 FROM items i JOIN users u ON u.id = i.owner_id
                                 LEFT JOIN communities c ON c.id = i.community_id WHERE i.id = ?`).get(r.target_id);
      target = item ? itemOut(item, { viewerId: req.user.id }) : null;
    } else {
      const user = db.prepare('SELECT * FROM users WHERE id = ?').get(r.target_id);
      target = user ? userOut(user) : null;
    }
    return {
      id: r.id,
      targetType: r.target_type,
      reason: r.reason,
      detail: r.detail,
      status: r.status,
      handleNote: r.handle_note,
      createdAt: r.created_at,
      handledAt: r.handled_at,
      reporter: { id: r.reporter_id, nickname: r.reporter_nickname },
      target,
    };
  });
  return ok(res, data);
}));

/** 处理举报：成立则下架物品并扣信用分 */
router.patch('/reports/:id', asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(id);
  if (!report) throw ApiError.notFound('举报不存在');
  if (report.status !== 'pending') throw ApiError.conflict('该举报已处理');
  const data = parse(schemas.handleReport, req.body);
  const ts = now();

  if (data.status === 'resolved') {
    if (report.target_type === 'item') {
      const item = db.prepare('SELECT * FROM items WHERE id = ?').get(report.target_id);
      if (item) {
        db.prepare("UPDATE items SET status = 'offline', updated_at = ? WHERE id = ?").run(ts, item.id);
        awardCredit(db, item.owner_id, RULES.credit.violation, '发布违规物品被举报处理', {
          refType: 'report', refId: id,
        });
        notify(db, item.owner_id, {
          type: 'audit', title: '物品因举报被下架',
          content: `「${item.title}」经核实违反社区规范，已下架并扣除信用分。`,
          refType: 'item', refId: item.id,
        });
      }
    } else {
      awardCredit(db, report.target_id, RULES.credit.violation, '违规行为被举报处理', {
        refType: 'report', refId: id,
      });
    }
  }

  db.prepare('UPDATE reports SET status = ?, handled_by = ?, handle_note = ?, handled_at = ? WHERE id = ?')
    .run(data.status, req.user.id, data.note, ts, id);
  notify(db, report.reporter_id, {
    type: 'report',
    title: '你的举报已处理',
    content: `举报 #${id} 处理结果：${data.status === 'resolved' ? '举报成立，已按社区规范处理' : '经核实未发现违规'}`,
    refType: 'report', refId: id,
  });
  return ok(res, { id, status: data.status });
}));

/** 用户管理 */
router.get('/users', asyncHandler(async (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT u.*, c.name AS community_name,
           (SELECT COUNT(*) FROM items i WHERE i.owner_id = u.id) AS item_count
      FROM users u LEFT JOIN communities c ON c.id = u.community_id
     ORDER BY u.credit_score DESC LIMIT 100`).all();
  return ok(res, rows.map((r) => ({ ...userOut(r), itemCount: r.item_count })));
}));

export default router;
