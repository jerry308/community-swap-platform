import test from 'node:test';
import assert from 'node:assert/strict';
import { explainIntent, parseIntent } from '../../server/services/nlp.js';

test('"用 A 换 B" 解析出给出物与目标物', () => {
  const intent = parseIntent('我想用九成新的山地车换一个台灯，最好在阳光花园附近 3 公里内');
  assert.equal(intent.action, 'swap');
  assert.match(intent.give.text, /山地车/);
  assert.match(intent.want.text, /台灯/);
  assert.equal(intent.want.category, 'appliance');
  assert.equal(intent.give.category, 'sports');
  assert.equal(intent.community, '阳光花园');
  assert.equal(intent.radiusMeters, 3000);
});

test('距离单位：米 / 公里', () => {
  assert.equal(parseIntent('想换台灯 500 米以内').radiusMeters, 500);
  assert.equal(parseIntent('想换台灯 2 公里以内').radiusMeters, 2000);
});

test('求物句型识别为 want', () => {
  const intent = parseIntent('求一本考研数学教材');
  assert.equal(intent.action, 'want');
  assert.match(intent.want.text, /考研数学教材/);
  assert.equal(intent.want.category, 'book');
});

test('赠送句型识别为 give', () => {
  const intent = parseIntent('免费送一个九成新的书架，自提');
  assert.equal(intent.action, 'give');
  assert.match(intent.give.text, /书架/);
});

test('无法识别时退化为关键词搜索', () => {
  const intent = parseIntent('露营装备');
  assert.equal(intent.action, 'browse');
  assert.ok(intent.keywords.length > 0);
});

test('空输入安全返回', () => {
  const intent = parseIntent('');
  assert.equal(intent.action, 'browse');
  assert.equal(intent.raw, '');
  assert.equal(parseIntent(undefined).raw, '');
});

test('意图解释文案可读', () => {
  const text = explainIntent(parseIntent('用山地车换台灯'));
  assert.match(text, /山地车/);
  assert.match(text, /台灯/);
});
