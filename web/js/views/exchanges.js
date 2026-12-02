import { api } from '../api.js';
import { store } from '../store.js';
import {
  EXCHANGE_STATUS, avatarHtml, coverHtml, emptyState, esc, fmtTime, modal, money, toast,
} from '../ui.js';

export default async function renderExchanges({ query }) {
  const view = document.getElementById('view');
  if (!store.isLoggedIn()) {
    location.hash = '#/login?next=/exchanges';
    return undefined;
  }

  const tab = query.tab || 'all';
  view.innerHTML = `
  <div class="container section">
    <div class="section-head">
      <div><h2>我的交换</h2><p class="muted">发起 → 接受 → 约定交接 → 双方确认 → 互评</p></div>
      <a class="btn" href="#/match">✨ 智能匹配</a>
    </div>
    <div class="tabs" id="tabs">
      <button data-tab="all" class="${tab === 'all' ? 'active' : ''}">全部</button>
      <button data-tab="todo" class="${tab === 'todo' ? 'active' : ''}">待我处理 <span class="badge amber" id="todo-count"></span></button>
      <button data-tab="ongoing" class="${tab === 'ongoing' ? 'active' : ''}">进行中</button>
      <button data-tab="completed" class="${tab === 'completed' ? 'active' : ''}">已完成</button>
    </div>
    <div class="card" id="list"><div class="skeleton" style="height:180px"></div></div>
  </div>`;

  const list = view.querySelector('#list');
  let all = [];

  async function load() {
    try {
      const { data } = await api.exchanges();
      all = data;
      const todo = all.filter((e) => (e.actions.canAccept || e.actions.canConfirm || e.actions.canReview));
      view.querySelector('#todo-count').textContent = todo.length || '';
      render();
    } catch (err) {
      list.innerHTML = emptyState('⚠️', '加载失败', err.message);
    }
  }

  function render() {
    const current = view.querySelector('[data-tab].active')?.dataset.tab || 'all';
    let rows = all;
    if (current === 'todo') rows = all.filter((e) => e.actions.canAccept || e.actions.canConfirm || e.actions.canReview);
    if (current === 'ongoing') rows = all.filter((e) => ['pending', 'accepted'].includes(e.status));
    if (current === 'completed') rows = all.filter((e) => e.status === 'completed');

    if (!rows.length) {
      list.innerHTML = emptyState('🔄', '这里还没有交换', '去发现页看看邻居的闲置，或让它智能匹配');
      return;
    }
    list.innerHTML = `<div>${rows.map(rowHtml).join('')}</div>`;
    bindActions();
  }

  function rowHtml(ex) {
    const status = EXCHANGE_STATUS[ex.status] || { text: ex.status, cls: 'grey' };
    const other = ex.role === 'requester' ? ex.owner : ex.requester;
    const iAmOwner = ex.role === 'owner';
    const actions = [];
    if (ex.actions.canAccept) actions.push(`<button class="btn sm primary" data-action="accept" data-id="${ex.id}">接受交换</button>`);
    if (ex.actions.canReject) actions.push(`<button class="btn sm" data-action="reject" data-id="${ex.id}">拒绝</button>`);
    if (ex.actions.canSchedule) actions.push(`<button class="btn sm" data-action="schedule" data-id="${ex.id}">约定交接</button>`);
    if (ex.actions.canConfirm) actions.push(`<button class="btn sm primary" data-action="confirm" data-id="${ex.id}">确认完成</button>`);
    if (ex.actions.canReview) actions.push(`<button class="btn sm" data-action="review" data-id="${ex.id}">去评价</button>`);
    if (ex.actions.canCancel) actions.push(`<button class="btn sm danger" data-action="cancel" data-id="${ex.id}">取消</button>`);

    return `
    <div class="exchange-row">
      <div>
        <div class="exchange-flow">
          <div class="exchange-item">
            ${coverHtml(ex.offer, { className: 'sm', showLabel: false })}
            <div style="min-width:0"><small class="muted">你拿出</small><strong>${esc(ex.offer.title)}</strong></div>
          </div>
          <span class="swap-icon">⇄</span>
          <div class="exchange-item">
            ${coverHtml(ex.target, { className: 'sm', showLabel: false })}
            <div style="min-width:0"><small class="muted">你换得</small><strong>${esc(ex.target.title)}</strong></div>
          </div>
        </div>
        <div class="row wrap muted small" style="margin-top:8px;gap:12px">
          <span class="badge ${status.cls}">${status.text}</span>
          <span class="row" style="gap:6px">${avatarHtml({ nickname: other.nickname }, 'sm')} ${iAmOwner ? '发起人' : '物品所有者'}：${esc(other.nickname)}</span>
          <span>${fmtTime(ex.createdAt)}</span>
          ${ex.meetPlace ? `<span>📍 ${esc(ex.meetPlace)}</span>` : ''}
          ${ex.meetTime ? `<span>🕒 ${esc(ex.meetTime)}</span>` : ''}
          ${ex.status === 'accepted' ? `<span class="badge ${ex.confirmed.mine ? 'green' : ''}">${ex.confirmed.mine ? '你已确认' : '待你确认'}</span>` : ''}
          ${ex.chainId ? '<span class="badge blue">三方交换</span>' : ''}
        </div>
        ${ex.message ? `<p class="small" style="margin:8px 0 0;color:var(--ink-500)">“${esc(ex.message)}”</p>` : ''}
      </div>
      <div class="row" style="justify-content:flex-end;flex-wrap:wrap;gap:8px">
        ${actions.join('') || `<a class="btn sm" href="#/item/${ex.target.id}">查看物品</a>`}
      </div>
    </div>`;
  }

  function bindActions() {
    list.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => handleAction(btn.dataset.action, Number(btn.dataset.id)));
    });
  }

  async function handleAction(action, id) {
    const ex = all.find((e) => e.id === id);
    if (action === 'confirm') {
      if (!window.confirm('确认已经完成实物交接？双方都确认后不可撤销。')) return;
    }
    if (action === 'review') return openReview(ex);

    try {
      if (action === 'schedule') return openSchedule(ex);
      await api.exchangeAction(id, action);
      toast('操作成功', 'ok');
      await load();
      await store.refreshUser().catch(() => {});
    } catch (err) {
      toast(err.message, 'err');
    }
    return undefined;
  }

  function openSchedule(ex) {
    modal({
      title: '约定交接时间与地点',
      body: `
        <div class="field"><label>交接地点</label><input class="input" id="mp" value="${esc(ex.meetPlace || '')}" placeholder="例如：3 号门快递柜旁" /></div>
        <div class="field"><label>交接时间</label><input class="input" id="mt" value="${esc(ex.meetTime || '')}" placeholder="例如：本周六 10:00" /></div>`,
      footer: '<button class="btn" data-cancel>取消</button><button class="btn primary" data-ok>保存</button>',
      onMount(host, close) {
        host.querySelector('[data-cancel]').addEventListener('click', close);
        host.querySelector('[data-ok]').addEventListener('click', async () => {
          try {
            await api.exchangeAction(ex.id, 'schedule', {
              meetPlace: host.querySelector('#mp').value.trim(),
              meetTime: host.querySelector('#mt').value.trim(),
            });
            close(); toast('已通知对方', 'ok'); load();
          } catch (err) { toast(err.message, 'err'); }
        });
      },
    });
  }

  function openReview(ex) {
    modal({
      title: '评价这次交换',
      body: `
        <div class="field"><label>这次交换体验如何？</label>
          <div class="row" id="stars" style="font-size:28px;gap:6px;color:#e2a03f;cursor:pointer">
            ${[1, 2, 3, 4, 5].map((n) => `<span data-star="${n}">★</span>`).join('')}
          </div>
        </div>
        <div class="field"><label>补充说明</label><textarea class="textarea" id="rv-comment" placeholder="物品是否和描述一致？沟通是否顺畅？"></textarea></div>
        <div class="field"><label>印象标签</label>
          <div class="row wrap" id="rv-tags">
            ${['准时', '描述真实', '好沟通', '物品干净', '热情'].map((t) => `<button type="button" class="chip" data-tag="${t}">${t}</button>`).join('')}
          </div>
        </div>`,
      footer: '<button class="btn" data-cancel>取消</button><button class="btn primary" data-ok>提交评价</button>',
      onMount(host, close) {
        let rating = 5;
        const chosen = new Set();
        const paint = () => host.querySelectorAll('[data-star]').forEach((s) => {
          s.style.color = Number(s.dataset.star) <= rating ? '#e2a03f' : '#d9d9d9';
        });
        paint();
        host.querySelectorAll('[data-star]').forEach((s) => {
          s.addEventListener('click', () => { rating = Number(s.dataset.star); paint(); });
        });
        host.querySelectorAll('[data-tag]').forEach((b) => {
          b.addEventListener('click', () => {
            if (chosen.has(b.dataset.tag)) { chosen.delete(b.dataset.tag); b.classList.remove('active'); } else { chosen.add(b.dataset.tag); b.classList.add('active'); }
          });
        });
        host.querySelector('[data-cancel]').addEventListener('click', close);
        host.querySelector('[data-ok]').addEventListener('click', async () => {
          try {
            await api.exchangeAction(ex.id, 'review', {
              rating,
              comment: host.querySelector('#rv-comment').value.trim(),
              tags: [...chosen],
            });
            close(); toast('感谢评价，好邻居被看见了', 'ok'); load();
          } catch (err) { toast(err.message, 'err'); }
        });
      },
    });
  }

  view.querySelector('#tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (!btn) return;
    view.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b === btn));
    render();
  });

  await load();
  void money;
  return undefined;
}
