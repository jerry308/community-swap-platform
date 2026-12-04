import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildIdf, categoryOf, cosine, createVectorSpace, detectTerms,
  termFrequency, tokenize, toVector,
} from '../../server/services/text.js';

test('词典分词：中文短句命中领域词并注入类别 token', () => {
  const tokens = tokenize('九成新捷安特山地自行车');
  assert.ok(tokens.includes('w:自行车'), '应识别出"自行车"');
  assert.ok(tokens.includes('#cat:sports'), '应注入运动户外类别');
});

test('同义词归一：单车 / 脚踏车 / 山地车 归一到自行车', () => {
  for (const word of ['单车', '脚踏车', '山地车']) {
    assert.equal(tokenize(word).includes('w:自行车'), true, `${word} 应归一为自行车`);
  }
});

test('英文与数字保留：Kindle Paperwhite 4', () => {
  const tokens = tokenize('Kindle Paperwhite 4 电子书');
  assert.ok(tokens.includes('kindle'));
  assert.ok(tokens.includes('paperwhite'));
  assert.ok(tokens.includes('w:电子书'));
});

test('空文本分词返回空数组', () => {
  assert.deepEqual(tokenize(''), []);
  assert.deepEqual(tokenize(null), []);
});

test('类别推断命中词典', () => {
  assert.equal(categoryOf('想换一台护眼台灯'), 'appliance');
  assert.equal(categoryOf('一套考研英语教材'), 'book');
  assert.equal(categoryOf('完全不相关的句子'), null);
});

test('实体词抽取去重且有序', () => {
  const terms = detectTerms('台灯和台灯都需要，再加一个咖啡机');
  assert.deepEqual(terms, ['台灯', '咖啡机']);
});

test('余弦相似度：语义接近 > 无关文本', () => {
  const docs = [
    '小米护眼台灯 学习 照明',
    '实木书桌 120cm 办公家具',
    '儿童绘本 童话 亲子阅读',
  ];
  const space = createVectorSpace(docs);
  const query = space.embed('想换一个台灯给孩子写作业');
  const simLamp = cosine(query, space.embed(docs[0]));
  const simBook = cosine(query, space.embed(docs[2]));
  assert.ok(simLamp > simBook, `台灯相似度应更高: ${simLamp} vs ${simBook}`);
  assert.ok(simLamp > 0.1);
});

test('向量自相似为 1，零向量不抛异常', () => {
  const space = createVectorSpace(['台灯 照明', '咖啡机 厨房']);
  const v = space.embed('台灯');
  assert.ok(Math.abs(cosine(v, v) - 1) < 1e-9);
  const empty = toVector(termFrequency(tokenize('')), space.idf);
  assert.equal(cosine(empty, v), 0);
});

test('IDF：出现在所有文档中的词权重最低', () => {
  const tfs = ['台灯 咖啡机', '台灯 键盘', '台灯 绘本'].map((t) => termFrequency(tokenize(t)));
  const idf = buildIdf(tfs);
  assert.ok(idf.get('w:台灯') < idf.get('w:咖啡机'));
});
