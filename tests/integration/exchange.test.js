import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { api, bootApp, register } from '../helpers/setup.js';

let ctx;
let alice; let bob; let carol;

async function publish(token, body) {
  const res = await api(ctx.base, '/items', { method: 'POST', token, body });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data.item;
}

before(async () => {
  ctx = await bootApp();
  alice = await register(ctx.base, 'alice');
  bob = await register(ctx.base, 'bob');
  carol = await register(ctx.base, 'carol');
});
after(async () => ctx.close());

test('完整交换生命周期：发起 → 接受 → 双方确认 → 交割 → 互评', async () => {
  const lamp = await publish(alice.token, { title: '护眼台灯 九成新', category: 'appliance', estValue: 120, expectedExchange: '想换一个机械键盘' });
  const keyboard = await publish(bob.token, { title: '机械键盘 87 键', category: 'digital', estValue: 260, expectedExchange: '想换一个台灯' });

  // 1. 发起
  const created = await api(ctx.base, '/exchanges', {
    method: 'POST', token: alice.token,
    body: { itemId: keyboard.id, offeredItemId: lamp.id, message: '可以换吗？', meetPlace: '1 号楼门厅', meetTime: '周六下午' },
  });
  assert.equal(created.status, 201);
  const exchangeId = created.body.data.id;
  assert.equal(created.body.data.status, 'pending');
  assert.equal(created.body.data.actions.canAccept, false, '发起人不能自己接受');

  // 2. 物品所有者接受
  const accepted = await api(ctx.base, `/exchanges/${exchangeId}/accept`, { method: 'POST', token: bob.token });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.data.status, 'accepted');

  // 物品进入"交换中"，不再出现在可交换列表
  const list = await api(ctx.base, '/items?pageSize=50');
  assert.ok(!list.body.data.some((it) => it.id === lamp.id));

  // 3. 发起人先确认，交换尚未完成
  const half = await api(ctx.base, `/exchanges/${exchangeId}/confirm`, { method: 'POST', token: alice.token });
  assert.equal(half.status, 200);
  assert.equal(half.body.data.status, 'accepted');
  assert.equal(half.body.data.confirmed.requester, true);

  // 4. 所有者确认，自动交割
  const done = await api(ctx.base, `/exchanges/${exchangeId}/confirm`, { method: 'POST', token: bob.token });
  assert.equal(done.status, 200);
  assert.equal(done.body.data.status, 'completed');

  // 5. 所有权互换 + 信用分 + 成交数
  const lampAfter = await api(ctx.base, `/items/${lamp.id}`);
  const keyboardAfter = await api(ctx.base, `/items/${keyboard.id}`);
  assert.equal(lampAfter.body.data.item.owner.id, bob.user.id);
  assert.equal(keyboardAfter.body.data.item.owner.id, alice.user.id);
  assert.equal(lampAfter.body.data.item.status, 'exchanged');

  const me = await api(ctx.base, '/auth/me', { token: alice.token });
  assert.equal(me.body.data.user.creditScore, 62);
  assert.equal(me.body.data.user.exchangeCount, 1);

  // 6. 互评
  const review = await api(ctx.base, `/exchanges/${exchangeId}/review`, {
    method: 'POST', token: alice.token, body: { rating: 5, comment: '键盘手感很好', tags: ['描述真实'] },
  });
  assert.equal(review.status, 201);
  const twice = await api(ctx.base, `/exchanges/${exchangeId}/review`, {
    method: 'POST', token: alice.token, body: { rating: 5 },
  });
  assert.equal(twice.status, 409);

  const bobProfile = await api(ctx.base, `/users/${bob.user.id}`);
  assert.equal(bobProfile.body.data.user.goodReviewCount, 1);
  assert.equal(bobProfile.body.data.user.creditScore, 64);
  assert.equal(bobProfile.body.data.rating.count, 1);
});

test('交换权限与状态校验', async () => {
  const mine = await publish(alice.token, { title: '我的台灯 A', category: 'appliance', estValue: 50 });
  const other = await publish(bob.token, { title: '鲍勃的键盘 A', category: 'digital', estValue: 60 });

  const self = await api(ctx.base, '/exchanges', {
    method: 'POST', token: alice.token, body: { itemId: mine.id, offeredItemId: mine.id },
  });
  assert.equal(self.status, 400, '不能和自己交换');

  const notMine = await api(ctx.base, '/exchanges', {
    method: 'POST', token: alice.token, body: { itemId: other.id, offeredItemId: other.id },
  });
  assert.equal(notMine.status, 403, '只能用自己的物品发起');

  const created = await api(ctx.base, '/exchanges', {
    method: 'POST', token: alice.token, body: { itemId: other.id, offeredItemId: mine.id },
  });
  assert.equal(created.status, 201);
  const id = created.body.data.id;

  const dup = await api(ctx.base, '/exchanges', {
    method: 'POST', token: alice.token, body: { itemId: other.id, offeredItemId: mine.id },
  });
  assert.equal(dup.status, 409, '不允许重复发起');

  const byWrongUser = await api(ctx.base, `/exchanges/${id}/accept`, { method: 'POST', token: carol.token });
  assert.equal(byWrongUser.status, 403);

  const observer = await api(ctx.base, `/exchanges/${id}`, { token: carol.token });
  assert.equal(observer.status, 403);

  const cancel = await api(ctx.base, `/exchanges/${id}/cancel`, { method: 'POST', token: alice.token });
  assert.equal(cancel.status, 200);
  assert.equal(cancel.body.data.status, 'cancelled');

  const acceptCancelled = await api(ctx.base, `/exchanges/${id}/accept`, { method: 'POST', token: bob.token });
  assert.equal(acceptCancelled.status, 409);
});

test('拒绝与重复确认的边界', async () => {
  const a = await publish(alice.token, { title: '闲置台灯 B', category: 'appliance', estValue: 30 });
  const b = await publish(bob.token, { title: '闲置键盘 B', category: 'digital', estValue: 40 });
  const created = await api(ctx.base, '/exchanges', {
    method: 'POST', token: alice.token, body: { itemId: b.id, offeredItemId: a.id },
  });
  const id = created.body.data.id;
  const rejected = await api(ctx.base, `/exchanges/${id}/reject`, { method: 'POST', token: bob.token });
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.data.status, 'rejected');

  const a2 = await publish(alice.token, { title: '闲置台灯 C', category: 'appliance', estValue: 30 });
  const b2 = await publish(bob.token, { title: '闲置键盘 C', category: 'digital', estValue: 40 });
  const created2 = await api(ctx.base, '/exchanges', {
    method: 'POST', token: alice.token, body: { itemId: b2.id, offeredItemId: a2.id },
  });
  const id2 = created2.body.data.id;
  await api(ctx.base, `/exchanges/${id2}/accept`, { method: 'POST', token: bob.token });
  const first = await api(ctx.base, `/exchanges/${id2}/confirm`, { method: 'POST', token: alice.token });
  assert.equal(first.status, 200);
  const again = await api(ctx.base, `/exchanges/${id2}/confirm`, { method: 'POST', token: alice.token });
  assert.equal(again.status, 409);
});

test('三方交换环：创建 → 全员确认 → 原子交割', async () => {
  // A 台灯 ← 想换键盘；B 键盘 ← 想换绘本；C 绘本 ← 想换台灯
  const lamp = await publish(alice.token, { title: '台灯 护眼 九成新', category: 'appliance', estValue: 100, expectedExchange: '想换一个机械键盘' });
  const keyboard = await publish(bob.token, { title: '机械键盘 红轴', category: 'digital', estValue: 200, expectedExchange: '想换一套儿童绘本' });
  const books = await publish(carol.token, { title: '儿童绘本 一套 20 册', category: 'book', estValue: 120, expectedExchange: '想换一台护眼台灯' });

  // 环顺序：绘本 → 键盘 → 台灯（items[k] 的主人想要 items[k+1]？不，是 items[k+1] 的主人想要 items[k]）
  const created = await api(ctx.base, '/chains', {
    method: 'POST', token: alice.token,
    body: { itemIds: [books.id, keyboard.id, lamp.id], message: '三人交换' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const chainId = created.body.data.id;
  assert.equal(created.body.data.members.length, 3);
  assert.equal(created.body.data.status, 'pending');

  const bad = await api(ctx.base, '/chains', {
    method: 'POST', token: alice.token, body: { itemIds: [books.id, keyboard.id, books.id] },
  });
  assert.equal(bad.status, 400);

  // 依次确认
  const c1 = await api(ctx.base, `/chains/${chainId}/confirm`, { method: 'POST', token: alice.token });
  assert.equal(c1.status, 200);
  assert.equal(c1.body.data.completed, false);

  const c2 = await api(ctx.base, `/chains/${chainId}/confirm`, { method: 'POST', token: bob.token });
  assert.equal(c2.body.data.completed, false);

  const c3 = await api(ctx.base, `/chains/${chainId}/confirm`, { method: 'POST', token: carol.token });
  assert.equal(c3.body.data.completed, true);
  assert.equal(c3.body.data.chain.status, 'completed');

  // 交割校验：台灯→carol，键盘→alice，绘本→bob
  const lampAfter = await api(ctx.base, `/items/${lamp.id}`);
  const kbAfter = await api(ctx.base, `/items/${keyboard.id}`);
  const booksAfter = await api(ctx.base, `/items/${books.id}`);
  assert.equal(lampAfter.body.data.item.owner.id, carol.user.id);
  assert.equal(kbAfter.body.data.item.owner.id, alice.user.id);
  assert.equal(booksAfter.body.data.item.owner.id, bob.user.id);
  assert.equal(lampAfter.body.data.item.status, 'exchanged');
});

test('交换环取消后物品恢复可交换', async () => {
  const i1 = await publish(alice.token, { title: '台灯 D', category: 'appliance', estValue: 90, expectedExchange: '想换键盘' });
  const i2 = await publish(bob.token, { title: '键盘 D', category: 'digital', estValue: 90, expectedExchange: '想换绘本' });
  const i3 = await publish(carol.token, { title: '绘本 D', category: 'book', estValue: 90, expectedExchange: '想换台灯' });
  const created = await api(ctx.base, '/chains', {
    method: 'POST', token: alice.token, body: { itemIds: [i3.id, i2.id, i1.id] },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const chainId = created.body.data.id;

  const reserved = await api(ctx.base, `/items/${i1.id}`);
  assert.equal(reserved.body.data.item.status, 'reserved');

  const cancelled = await api(ctx.base, `/chains/${chainId}/cancel`, { method: 'POST', token: bob.token });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.data.chain.status, 'cancelled');

  const available = await api(ctx.base, `/items/${i1.id}`);
  assert.equal(available.body.data.item.status, 'available');
});

test('交换单列表与消息会话', async () => {
  const list = await api(ctx.base, '/exchanges', { token: alice.token });
  assert.ok(list.body.data.length >= 1);

  const msg = await api(ctx.base, '/messages', {
    method: 'POST', token: alice.token,
    body: { toUserId: bob.user.id, itemId: 1, content: '你好，这台灯还在吗？' },
  });
  assert.equal(msg.status, 201);
  const convId = msg.body.data.conversationId;

  const convs = await api(ctx.base, '/conversations', { token: bob.token });
  assert.ok(convs.body.data.some((c) => c.id === convId));
  assert.ok(convs.body.data.find((c) => c.id === convId).unread >= 1);

  const messages = await api(ctx.base, `/conversations/${convId}/messages`, { token: bob.token });
  assert.equal(messages.status, 200);
  assert.equal(messages.body.data.at(-1).content, '你好，这台灯还在吗？');
});
