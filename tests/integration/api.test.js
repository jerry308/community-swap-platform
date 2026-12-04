import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { api, bootApp, login, register } from '../helpers/setup.js';

let ctx;
before(async () => { ctx = await bootApp(); });
after(async () => ctx.close());

test('健康检查与社区列表', async () => {
  const health = await api(ctx.base, '/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.data.status, 'ok');

  const communities = await api(ctx.base, '/communities');
  assert.equal(communities.status, 200);
  assert.equal(communities.body.data.length, 3);
  assert.ok(communities.body.data[0].memberCount > 0);
});

test('注册参数校验与重复用户名', async () => {
  const bad = await api(ctx.base, '/auth/register', {
    method: 'POST',
    body: { username: 'ab', password: '123456', nickname: '短名' },
  });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error.code, 'VALIDATION_ERROR');

  const noCommunity = await api(ctx.base, '/auth/register', {
    method: 'POST',
    body: { username: 'nocm', password: '123456', nickname: '无社区' },
  });
  assert.equal(noCommunity.status, 400);

  const ok = await register(ctx.base, 'dup');
  assert.ok(ok.token);
  const dup = await api(ctx.base, '/auth/register', {
    method: 'POST',
    body: { username: 't_dup', password: 'test1234', nickname: '重复', communityId: 1 },
  });
  assert.equal(dup.status, 409);
});

test('登录失败与成功', async () => {
  const wrong = await api(ctx.base, '/auth/login', {
    method: 'POST', body: { username: 'taixin', password: 'wrong-pass' },
  });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.body.error.code, 'INVALID_CREDENTIALS');

  const ok = await api(ctx.base, '/auth/login', {
    method: 'POST', body: { username: 'taixin', password: '123456' },
  });
  assert.equal(ok.status, 200);
  assert.ok(ok.body.data.token);
  assert.equal(ok.body.data.user.nickname, '邰新');
  assert.ok(ok.body.data.user.creditScore > 0);
});

test('未登录访问受保护接口返回 401', async () => {
  const res = await api(ctx.base, '/auth/me');
  assert.equal(res.status, 401);
  assert.equal(res.body.error.code, 'UNAUTHORIZED');
});

test('物品列表：分页、分类过滤与关键词检索', async () => {
  const all = await api(ctx.base, '/items?pageSize=5');
  assert.equal(all.status, 200);
  assert.equal(all.body.data.length, 5);
  assert.ok(all.body.meta.total >= 30);

  const books = await api(ctx.base, '/items?category=book');
  assert.ok(books.body.data.length > 0);
  assert.ok(books.body.data.every((it) => it.category === 'book'));

  const search = await api(ctx.base, '/items?q=台灯');
  assert.ok(search.body.data.length > 0);
  assert.match(search.body.data[0].title, /台灯/);

  const none = await api(ctx.base, '/items?q=完全不存在的物品xyz');
  assert.equal(none.body.data.length, 0);
});

test('物品详情：浏览量累加、相似推荐、非法 id 404', async () => {
  const first = await api(ctx.base, '/items/1');
  assert.equal(first.status, 200);
  const views = first.body.data.item.viewCount;
  const second = await api(ctx.base, '/items/1');
  assert.equal(second.body.data.item.viewCount, views + 1);
  assert.ok(Array.isArray(second.body.data.similar));

  const missing = await api(ctx.base, '/items/999999');
  assert.equal(missing.status, 404);
});

test('发布物品：自动打标、类别兜底与违规拦截', async () => {
  const { token } = await register(ctx.base, 'publisher');
  const res = await api(ctx.base, '/items', {
    method: 'POST',
    token,
    body: {
      title: '小米护眼台灯 九成新',
      description: '给孩子写作业用的，现在换了落地灯',
      expectedExchange: '想换一个机械键盘',
      estValue: 120,
    },
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.data.item.category, 'appliance', '应自动推断为家电');
  assert.ok(res.body.data.autoTags.length > 0, '应返回自动标签');
  assert.ok(res.body.data.item.tags.length > 0);
  assert.equal(res.body.data.item.status, 'available');

  const bad = await api(ctx.base, '/items', {
    method: 'POST', token, body: { title: '出', category: 'book' },
  });
  assert.equal(bad.status, 400);

  const prohibited = await api(ctx.base, '/items', {
    method: 'POST',
    token,
    body: { title: '全新电子烟 低价转让', category: 'other' },
  });
  assert.equal(prohibited.status, 201);
  assert.equal(prohibited.body.data.item.status, 'pending_review');
  assert.equal(prohibited.body.data.moderation.flagged, true);
});

test('编辑物品：非本人 403，本人可改价', async () => {
  const owner = await register(ctx.base, 'edit1');
  const other = await register(ctx.base, 'edit2');
  const item = await api(ctx.base, '/items', {
    method: 'POST', token: owner.token,
    body: { title: '闲置台灯一只', category: 'appliance', estValue: 100 },
  });
  const id = item.body.data.item.id;

  const denied = await api(ctx.base, `/items/${id}`, {
    method: 'PATCH', token: other.token, body: { estValue: 10 },
  });
  assert.equal(denied.status, 403);

  const updated = await api(ctx.base, `/items/${id}`, {
    method: 'PATCH', token: owner.token, body: { estValue: 88 },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.item.estValue, 88);
});

test('收藏与取消收藏：想要人数成对维护', async () => {
  const { token } = await register(ctx.base, 'fav');
  const before = await api(ctx.base, '/items/4');
  const baseWant = before.body.data.item.wantCount;

  const on = await api(ctx.base, '/items/4/favorite', { method: 'POST', token });
  assert.equal(on.body.data.favorited, true);
  const afterOn = await api(ctx.base, '/items/4');
  assert.equal(afterOn.body.data.item.wantCount, baseWant + 1);

  const list = await api(ctx.base, '/items/mine/favorites', { token });
  assert.ok(list.body.data.some((it) => it.id === 4));

  const off = await api(ctx.base, '/items/4/favorite', { method: 'POST', token });
  assert.equal(off.body.data.favorited, false);
  const afterOff = await api(ctx.base, '/items/4');
  assert.equal(afterOff.body.data.item.wantCount, baseWant);
});

test('自然语言找物：返回意图解释与结果', async () => {
  const res = await api(ctx.base, '/ai/search?q=' + encodeURIComponent('我想用山地车换一个台灯'));
  assert.equal(res.status, 200);
  assert.equal(res.body.data.intent.action, 'swap');
  assert.match(res.body.data.explanation, /换/);
  assert.ok(res.body.data.items.length > 0);
});

test('智能匹配与三方交换环接口', async () => {
  const token = await login(ctx.base, 'taixin');
  const matches = await api(ctx.base, '/ai/matches/1', { token });
  assert.equal(matches.status, 200);
  assert.ok(matches.body.data.matches[0].matchScore > 0);

  const chains = await api(ctx.base, '/ai/chains/2', { token });
  assert.equal(chains.status, 200);
  assert.ok(Array.isArray(chains.body.data.chains));

  const rec = await api(ctx.base, '/ai/recommendations', { token });
  assert.equal(rec.status, 200);
  assert.ok(rec.body.data.items.length > 0);
});

test('智能标签接口', async () => {
  const res = await api(ctx.base, '/ai/tags?title=' + encodeURIComponent('九成新跑步机') + '&description=' + encodeURIComponent('搬家出'));
  assert.equal(res.status, 200);
  assert.ok(res.body.data.tags.includes('跑步机'));
  assert.equal(res.body.data.category, 'sports');
});

test('邻居主页资料与评价聚合', async () => {
  const res = await api(ctx.base, '/users/1');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.user.nickname, '邰新');
  assert.ok(res.body.data.user.username === undefined, '他人资料不应暴露用户名');
  assert.ok(Array.isArray(res.body.data.items));
  const missing = await api(ctx.base, '/users/99999');
  assert.equal(missing.status, 404);
});

test('普通居民访问运营接口 403，管理员可看统计', async () => {
  const resident = await login(ctx.base, 'taixin');
  const denied = await api(ctx.base, '/admin/stats', { token: resident });
  assert.equal(denied.status, 403);

  const admin = await login(ctx.base, 'admin');
  const stats = await api(ctx.base, '/admin/stats', { token: admin });
  assert.equal(stats.status, 200);
  assert.ok(stats.body.data.overview.users >= 14);
  assert.ok(stats.body.data.overview.items >= 40);
});

test('举报与管理员处理', async () => {
  const reporter = await login(ctx.base, 'taixin');
  const report = await api(ctx.base, '/items/4/report', {
    method: 'POST', token: reporter,
    body: { reason: 'fake', detail: '描述与实际不符' },
  });
  assert.equal(report.status, 201);

  const admin = await login(ctx.base, 'admin');
  const list = await api(ctx.base, '/admin/reports', { token: admin });
  assert.ok(list.body.data.length >= 1);
  const target = list.body.data[0];

  const handled = await api(ctx.base, `/admin/reports/${target.id}`, {
    method: 'PATCH', token: admin, body: { status: 'resolved', note: '已核实下架' },
  });
  assert.equal(handled.status, 200);
  const again = await api(ctx.base, `/admin/reports/${target.id}`, {
    method: 'PATCH', token: admin, body: { status: 'resolved' },
  });
  assert.equal(again.status, 409);
});

test('通知列表与已读标记', async () => {
  const token = await login(ctx.base, 'taixin');
  const res = await api(ctx.base, '/users/me/notifications', { token });
  assert.equal(res.status, 200);
  assert.ok(res.body.data.list.length > 0);
  const read = await api(ctx.base, '/users/me/notifications/read', { method: 'POST', token, body: {} });
  assert.equal(read.status, 200);
});

test('未知接口返回统一 404 结构', async () => {
  const res = await api(ctx.base, '/not-exists');
  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, 'NOT_FOUND');
});

test('非法 JSON 请求体返回 400', async () => {
  const res = await fetch(`${ctx.base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"username": ',
  });
  assert.equal(res.status, 400);
  const json = await res.json();
  assert.equal(json.error.code, 'BAD_JSON');
});
