import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, setDb, closeDb } from '../../server/db/index.js';
import { seedAll } from '../../server/db/seed.js';
import { awardCredit, clampCredit, levelOf } from '../../server/services/credit.js';
import { moderateText, suggestTags, guessCategory } from '../../server/services/tagger.js';

let db;
before(() => {
  db = openDb(':memory:');
  setDb(db);
  seedAll(db);
});
after(() => closeDb());

test('信用分边界收敛在 0-100', () => {
  assert.equal(clampCredit(-20), 0);
  assert.equal(clampCredit(130), 100);
  assert.equal(clampCredit(67.6), 68);
});

test('等级划分', () => {
  assert.equal(levelOf(95).name, '金牌邻居');
  assert.equal(levelOf(80).name, '银牌邻居');
  assert.equal(levelOf(60).name, '普通邻居');
  assert.equal(levelOf(20).name, '观察期邻居');
});

test('加分写流水且不越界', () => {
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get('wuxiao');
  const before = user.credit_score;
  const next = awardCredit(db, user.id, 5, '单元测试加分', { refType: 'test', refId: 1 });
  assert.equal(next, Math.min(100, before + 5));
  const log = db.prepare('SELECT * FROM credit_logs WHERE user_id = ? ORDER BY id DESC').get(user.id);
  assert.equal(log.change, 5);
  assert.equal(log.reason, '单元测试加分');
});

test('扣分不会低于 0', () => {
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get('wuxiao');
  awardCredit(db, user.id, -999, '恶意扣分');
  const row = db.prepare('SELECT credit_score FROM users WHERE id = ?').get(user.id);
  assert.equal(row.credit_score, 0);
});

test('不存在的用户返回 null', () => {
  assert.equal(awardCredit(db, 999999, 5, 'x'), null);
});

test('违规内容审核拦截', () => {
  assert.equal(moderateText('全新电子烟', '').flagged, true);
  assert.equal(moderateText('转让处方药', '').flagged, true);
  assert.equal(moderateText('九成新山地车', '骑行 300 公里').flagged, false);
});

test('智能标签：优先词典命中，最多 5 个', () => {
  const tags = suggestTags('小米护眼台灯 Pro', '买给孩子写作业用，九成新', 'appliance');
  assert.ok(tags.includes('台灯'));
  assert.ok(tags.length <= 5);
  assert.ok(tags.length > 0);
});

test('类别兜底推断', () => {
  assert.equal(guessCategory('乐高城市系列积木', '轨道齐全'), 'toy');
  assert.equal(guessCategory('随便什么东西', ''), 'other');
});
