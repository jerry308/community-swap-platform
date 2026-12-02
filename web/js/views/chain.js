import { api } from '../api.js';
import { store } from '../store.js';
import { avatarHtml, coverHtml, emptyState, esc, fmtTime, toast } from '../ui.js';

export default async function renderChain({ params }) {
  const view = document.getElementById('view');
  if (!store.isLoggedIn()) {
    location.hash = '#/login?next=/exchanges';
    return undefined;
  }

  view.innerHTML = '<div class="container section"><div class="card pad"><div class="skeleton" style="height:220px"></div></div></div>';
  let chain;
  try {
    ({ data: chain } = await api.chain(params.id));
  } catch (err) {
    view.innerHTML = `<div class="container section">${emptyState('⚠️', '加载失败', err.message)}</div>`;
    return undefined;
  }

  const mine = chain.members.find((m) => m.isMe);
  view.innerHTML = `
  <div class="container section">
    <a href="#/exchanges" class="muted small">← 返回我的交换</a>
    <div class="section-head" style="margin-top:12px">
      <div>
        <h2>三方交换环 #${chain.id}</h2>
        <p class="muted">由 ${esc(chain.initiator.nickname)} 发起 · ${fmtTime(chain.createdAt)} · ${chain.confirmedCount}/${chain.total} 人已确认</p>
      </div>
      <span class="badge ${chain.status === 'completed' ? 'green' : chain.status === 'cancelled' ? 'grey' : 'amber'}">
        ${chain.status === 'completed' ? '已完成交割' : chain.status === 'cancelled' ? '已取消' : '等待确认'}
      </span>
    </div>

    <div class="card pad" style="margin-bottom:18px">
      <div class="chain-flow" style="justify-content:space-between">
        ${chain.members.map((m, index) => `
          <div class="chain-node" style="width:150px">
            <a href="#/item/${m.give.id}">${coverHtml(m.give, { showLabel: false })}</a>
            <strong style="font-size:13px">${esc(m.give.title.slice(0, 12))}</strong>
            <div class="row" style="gap:6px;justify-content:center">
              ${avatarHtml({ nickname: m.nickname }, 'sm')}
              <small>${esc(m.nickname)}${m.isMe ? '（我）' : ''}</small>
            </div>
            <span class="badge ${m.confirmed ? 'green' : 'grey'}" style="margin-top:4px">${m.confirmed ? '已确认' : '待确认'}</span>
          </div>
          ${index < chain.members.length - 1 ? '<span class="chain-arrow">→</span>' : '<span class="chain-arrow">↺</span>'}
        `).join('')}
      </div>
      <p class="muted small" style="margin:14px 0 0">箭头表示物品流向：你的物品交给下一位邻居，你收到上一位邻居的物品。三人全部确认后一次性完成交割。</p>
    </div>

    <div class="card pad">
      <h3>我的部分</h3>
      ${mine ? `
        <div class="row" style="gap:24px;flex-wrap:wrap">
          <div><div class="muted small">我交出</div><a href="#/item/${mine.give.id}" style="font-weight:700">${esc(mine.give.title)}</a></div>
          <div><div class="muted small">我换得</div><a href="#/item/${mine.receive.id}" style="font-weight:700">${esc(mine.receive.title)}</a></div>
        </div>` : '<p class="muted">你不是该交换环成员，仅可查看。</p>'}
      <div class="divider"></div>
      <div class="row" style="justify-content:flex-end">
        ${chain.status === 'pending' && mine ? `
          <button class="btn danger" id="btn-cancel">取消交换环</button>
          <button class="btn primary" id="btn-confirm" ${mine.confirmed ? 'disabled' : ''}>${mine.confirmed ? '已确认，等待邻居' : '确认参与并完成交接'}</button>
        ` : ''}
      </div>
    </div>
  </div>`;

  view.querySelector('#btn-confirm')?.addEventListener('click', async () => {
    if (!window.confirm('确认后请尽快完成线下交接，三人全部确认后物品将自动交割。')) return;
    try {
      const { data } = await api.chainAction(chain.id, 'confirm');
      toast(data.completed ? '三方交换完成 🎉' : '已确认，等待其他邻居', 'ok');
      await store.refreshUser().catch(() => {});
      setTimeout(() => renderChain({ params }), 500);
    } catch (err) { toast(err.message, 'err'); }
  });

  view.querySelector('#btn-cancel')?.addEventListener('click', async () => {
    if (!window.confirm('取消后所有物品会恢复到可交换状态，确定吗？')) return;
    try {
      await api.chainAction(chain.id, 'cancel');
      toast('交换环已取消', 'ok');
      setTimeout(() => renderChain({ params }), 400);
    } catch (err) { toast(err.message, 'err'); }
  });

  return undefined;
}
