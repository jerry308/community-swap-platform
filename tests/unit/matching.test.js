import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, setDb, closeDb } from '../../server/db/index.js';
import { seedAll } from '../../server/db/seed.js';
import {
  buildSpace, findChains, findMatches, intentSimilarity, loadPool, safeTags, verifyChain,
} from '../../server/services/matching.js';

let db;

before(() => {
  db = openDb(':memory:');
  setDb(db);
  seedAll(db);
});

after(() => closeDb());

test('演示数据完整写入', () => {
  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM items').get().c, 40);
  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM users').get().c, 14);
});

test('双向匹配：山地车 ↔ 护眼台灯 互为候选且分数最高', () => {
  const bike = db.prepare("SELECT id FROM items WHERE title LIKE '%捷安特%'").get().id;
  const result = findMatches(db, bike, { limit: 10 });
  assert.ok(result);
  assert.ok(result.matches.length > 0);
  const top = result.matches[0];
  assert.match(top.item.title, /台灯/);
  assert.ok(top.score > 40, `匹配分数过低: ${top.score}`);
  assert.ok(top.breakdown.want > 0.3 && top.breakdown.back > 0.3, '应双向命中');
  assert.equal(top.item.owner_id === result.source.owner_id, false, '不能匹配到自己的物品');
});

test('匹配结果按分数降序且不含自身', () => {
  const id = db.prepare("SELECT id FROM items WHERE title LIKE '%Kindle%'").get().id;
  const { matches, source } = findMatches(db, id);
  for (let i = 1; i < matches.length; i += 1) {
    assert.ok(matches[i - 1].score >= matches[i].score);
  }
  assert.ok(matches.every((m) => m.item.id !== source.id));
});

test('不存在的物品返回 null', () => {
  assert.equal(findMatches(db, 999999), null);
  assert.equal(findChains(db, 999999), null);
});

test('三方交换环：Kindle → 婴儿推车 → 咖啡机 构成闭环', () => {
  const kindle = db.prepare("SELECT id FROM items WHERE title LIKE '%Kindle%'").get().id;
  const result = findChains(db, kindle);
  assert.ok(result.chains.length >= 1, '应至少找到一个交换环');
  const chain = result.chains[0];
  assert.equal(chain.items.length, 3);
  const owners = new Set(chain.items.map((it) => it.owner_id));
  assert.equal(owners.size, 3, '环内三件物品必须来自不同邻居');
  assert.ok(chain.score > 0);
  // 环的首尾必须是源物品本身
  assert.equal(chain.items[0].id, kindle);
});

test('交换环校验：物品不足或归属重复时拒绝', () => {
  const kindle = db.prepare("SELECT id FROM items WHERE title LIKE '%Kindle%'").get();
  const desk = db.prepare("SELECT id FROM items WHERE title LIKE '%实木书桌%'").get();
  assert.equal(verifyChain(db, [kindle.id, desk.id, kindle.id]).ok, false);
  assert.equal(verifyChain(db, [999991, 999992, 999993]).ok, false);
});

test('双通道相似度：关键词命中显著提升分数', () => {
  const pool = loadPool(db);
  const space = buildSpace(pool);
  const lamp = pool.find((it) => it.title.includes('护眼台灯'));
  const other = pool.find((it) => it.title.includes('咖啡机'));
  const expect = '想换一台护眼台灯或者桌面小家电';
  const sLamp = intentSimilarity(expect, lamp, space, space.embedItem(lamp));
  const sOther = intentSimilarity(expect, other, space, space.embedItem(other));
  assert.ok(sLamp > 0.6, `命中关键词应高分: ${sLamp}`);
  assert.ok(sLamp > sOther);
  assert.equal(intentSimilarity('', lamp, space, space.embedItem(lamp)), 0);
});

test('标签解析容错：非法 JSON 退化为空数组', () => {
  assert.deepEqual(safeTags({ tags: 'not-json' }), []);
  assert.deepEqual(safeTags({ tags: '["台灯"]' }), ['台灯']);
});
