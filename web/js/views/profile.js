import { api } from '../api.js';
import { store } from '../store.js';
import {
  avatarHtml, coverHtml, emptyState, esc, fmtTime, itemCard, levelBadge, modal, money, stars, toast,
} from '../ui.js';

export default async function renderProfile({ params, query }) {
  const view = document.getElementById('view');
  if (!store.isLoggedIn()) {
    location.hash = '#/login?next=/me';
    return undefined;
  }
  const isSelf = !params.id;
  const userId = isSelf ? store.user.id : Number(params.id);

  let profile;
  try {
    ({ data: profile } = await api.profile(userId));
  } catch (err) {
    view.innerHTML = `<div class="container section">${emptyState('⚠️', '加载失败', err.message)}</div>`;
    return undefined;
  }

  const user = profile.user;
  const tab = query.tab || 'items';

  view.innerHTML = `
  <div class="container section">
    <section class="card pad">
      <div class="profile-head">
        ${avatarHtml(user, 'lg')}
        <div class="grow">
          <div class="row wrap" style="gap:10px">
            <h2 style="margin:0">${esc(user.nickname)}</h2>
            ${levelBadge(user.creditScore, user.level)}
            ${user.role !== 'resident' ? '<span class="badge blue">社区管理</span>' : ''}
          </div>
          <p class="muted small" style="margin:6px 0 0">
            ${esc(user.communityName || '未加入社区')}${user.building ? ` · ${esc(user.building)}${esc(user.room)}` : ''}
            · 加入于 ${fmtTime(user.createdAt)}
          </p>
          <p style="margin:8px 0 0">${esc(user.bio || '这位邻居还没有填写简介')}</p>
        </div>
        ${isSelf ? '<button class="btn" id="btn-edit">编辑资料</button>' : ''}
      </div>
      <div class="divider"></div>
      <div class="stat-grid">
        <div class="stat"><b>${user.exchangeCount}</b><span>完成交换</span></div>
        <div class="stat"><b>${user.goodReviewCount}</b><span>收到好评</span></div>
        <div class="stat"><b>${profile.rating.count}</b><span>评价条数</span></div>
        <div class="stat"><b>${profile.rating.average || '—'}</b><span>平均评分</span></div>
      </div>
      ${isSelf ? `
        <div class="divider"></div>
        <div class="row between" style="margin-bottom:8px">
          <span class="small">信用分 <b style="color:var(--green-700);font-size:18px">${user.creditScore}</b> / 100</span>
          <span class="muted small">${esc(user.level.name)}</span>
        </div>
        <div class="credit-bar"><i style="width:${Math.min(100, user.creditScore)}%"></i></div>` : ''}
    </section>

    <div class="tabs" style="margin-top:22px" id="tabs">
      <button data-tab="items" class="${tab === 'items' ? 'active' : ''}">在架闲置 (${profile.items.length})</button>
      ${isSelf ? `<button data-tab="favorites" class="${tab === 'favorites' ? 'active' : ''}">我的收藏</button>
      <button data-tab="credit" class="${tab === 'credit' ? 'active' : ''}">信用流水</button>
      <button data-tab="notices" class="${tab === 'notices' ? 'active' : ''}">通知</button>` : ''}
      <button data-tab="reviews" class="${tab === 'reviews' ? 'active' : ''}">邻居评价 (${profile.reviews.length})</button>
    </div>
    <div id="pane"></div>
  </div>`;

  const pane = view.querySelector('#pane');
  const $ = (sel) => view.querySelector(sel);

  view.querySelector('#tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (!btn) return;
    view.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b === btn));
    renderPane(btn.dataset.tab);
  });

  async function renderPane(name) {
    pane.innerHTML = '<div class="skeleton" style="height:140px"></div>';
    try {
      if (name === 'items') {
        pane.innerHTML = profile.items.length
          ? `<div class="grid-items">${profile.items.map((it) => itemCard(it)).join('')}</div>`
          : emptyState('📦', '暂无在架闲置');
      } else if (name === 'favorites') {
        const { data } = await api.favorites();
        pane.innerHTML = data.length
          ? `<div class="grid-items">${data.map((it) => itemCard(it)).join('')}</div>`
          : emptyState('♡', '还没有收藏', '在物品详情页点小心心收藏');
      } else if (name === 'credit') {
        const { data } = await api.credit();
        pane.innerHTML = `
          <div class="card pad">
            <div class="row between" style="margin-bottom:12px">
              <strong>当前信用分 ${data.creditScore}</strong>
              <span class="muted small">累计 +${data.summary.gained || 0} / ${data.summary.lost || 0}</span>
            </div>
            <div class="list-plain">
              ${data.logs.length ? data.logs.map((log) => `
                <div>
                  <div><div>${esc(log.reason)}</div><div class="muted small">${fmtTime(log.created_at)}</div></div>
                  <b style="color:${log.change >= 0 ? 'var(--green-700)' : 'var(--red-600)'}">${log.change >= 0 ? '+' : ''}${log.change}</b>
                </div>`).join('') : '<p class="muted">暂无信用记录</p>'}
            </div>
          </div>`;
      } else if (name === 'notices') {
        const { data } = await api.notifications();
        pane.innerHTML = data.list.length ? `
          <div class="card">
            ${data.list.map((n) => `
              <div class="exchange-row" style="grid-template-columns:1fr auto">
                <div>
                  <strong>${esc(n.title)} ${n.isRead ? '' : '<span class="badge green">新</span>'}</strong>
                  <p class="muted small" style="margin:4px 0 0">${esc(n.content)}</p>
                  <span class="muted" style="font-size:11px">${fmtTime(n.createdAt)}</span>
                </div>
                ${n.refType === 'exchange' ? `<a class="btn sm" href="#/exchanges">查看</a>` : ''}
                ${n.refType === 'chain' ? `<a class="btn sm" href="#/exchanges">查看</a>` : ''}
                ${n.refType === 'item' && n.refId ? `<a class="btn sm" href="#/item/${n.refId}">查看物品</a>` : ''}
              </div>`).join('')}
          </div>` : emptyState('🔔', '暂无通知');
        await api.readNotifications();
        store.refreshNotifications().catch(() => {});
      } else if (name === 'reviews') {
        pane.innerHTML = profile.reviews.length ? `
          <div class="stack">
            ${profile.reviews.map((r) => `
              <div class="card pad">
                <div class="row between">
                  <div class="row" style="gap:8px">${avatarHtml({ nickname: r.reviewer.nickname }, 'sm')}
                    <strong>${esc(r.reviewer.nickname)}</strong></div>
                  <span style="color:#e2a03f">${stars(r.rating)}</span>
                </div>
                <p style="margin:8px 0 6px">${esc(r.comment || '（无文字评价）')}</p>
                <div class="row wrap muted small" style="gap:6px">
                  ${r.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}
                  <span>${fmtTime(r.createdAt)}</span>
                </div>
              </div>`).join('')}
          </div>` : emptyState('⭐', '还没有收到评价');
      }
    } catch (err) {
      pane.innerHTML = emptyState('⚠️', '加载失败', err.message);
    }
  }

  $('#btn-edit')?.addEventListener('click', () => {
    modal({
      title: '编辑个人资料',
      body: `
        <div class="field"><label>昵称</label><input class="input" id="p-nick" value="${esc(user.nickname)}" maxlength="20" /></div>
        <div class="field"><label>个人简介</label><textarea class="textarea" id="p-bio" maxlength="200">${esc(user.bio)}</textarea></div>
        <div class="form-grid">
          <div class="field"><label>楼栋</label><input class="input" id="p-building" value="${esc(user.building)}" maxlength="20" /></div>
          <div class="field"><label>房号</label><input class="input" id="p-room" value="${esc(user.room)}" maxlength="20" /></div>
        </div>
        <div class="field"><label>手机号</label><input class="input" id="p-phone" value="${esc(user.phone || '')}" maxlength="11" /></div>`,
      footer: '<button class="btn" data-cancel>取消</button><button class="btn primary" data-ok>保存</button>',
      onMount(host, close) {
        host.querySelector('[data-cancel]').addEventListener('click', close);
        host.querySelector('[data-ok]').addEventListener('click', async () => {
          try {
            await api.updateProfile({
              nickname: host.querySelector('#p-nick').value.trim(),
              bio: host.querySelector('#p-bio').value.trim(),
              building: host.querySelector('#p-building').value.trim(),
              room: host.querySelector('#p-room').value.trim(),
              phone: host.querySelector('#p-phone').value.trim(),
            });
            close();
            toast('资料已更新', 'ok');
            await store.refreshUser();
            location.reload();
          } catch (err) { toast(err.message, 'err'); }
        });
      },
    });
  });

  await renderPane(tab);
  void money;
  return undefined;
}
