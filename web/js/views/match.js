import { api } from '../api.js';
import { store } from '../store.js';
import { coverHtml, emptyState, esc, money, toast } from '../ui.js';

export default async function renderMatch({ params, query }) {
  const view = document.getElementById('view');
  if (!store.isLoggedIn()) {
    location.hash = '#/login?next=/match';
    return undefined;
  }

  let mine = [];
  try {
    const { data } = await api.myItems();
    mine = data.filter((it) => it.status === 'available');
  } catch (err) {
    view.innerHTML = `<div class="container section">${emptyState('⚠️', '加载失败', err.message)}</div>`;
    return undefined;
  }

  if (!mine.length) {
    view.innerHTML = `<div class="container section">
      ${emptyState('📦', '先发布一件闲置吧', '有了物品，AI 才能帮你找"他正好想要你的闲置"的邻居')}
      <div style="text-align:center"><a class="btn primary" href="#/publish">＋ 发布闲置</a></div>
    </div>`;
    return undefined;
  }

  const selectedId = Number(params.itemId || query.item || mine[0].id);
  const selected = mine.find((it) => it.id === selectedId) || mine[0];

  view.innerHTML = `
  <div class="container section">
    <div class="section-head">
      <div>
        <h2>智能换物匹配</h2>
        <p class="muted">双向意向打分：既看"你想要什么"，也看"对方想要什么"</p>
      </div>
      <a class="btn" href="#/publish">＋ 发布新闲置</a>
    </div>

    <div class="card pad" style="margin-bottom:18px">
      <label class="muted small" style="display:block;margin-bottom:8px">选择要拿出交换的物品</label>
      <div class="row wrap" id="my-items">
        ${mine.map((it) => `
          <button class="chip ${it.id === selected.id ? 'active' : ''}" data-item="${it.id}">
            ${esc(it.title.length > 14 ? `${it.title.slice(0, 14)}…` : it.title)}
          </button>`).join('')}
      </div>
    </div>

    <div class="card pad" style="margin-bottom:20px;background:linear-gradient(120deg,#f2fbf6,#fff)">
      <div class="row" style="gap:16px;align-items:flex-start">
        <div style="width:120px;flex-shrink:0">${coverHtml(selected)}</div>
        <div class="grow">
          <h3 style="margin-bottom:6px">${esc(selected.title)}</h3>
          <p class="muted small" style="margin-bottom:8px">期望交换：${esc(selected.expectedExchange || '未填写（匹配会退化为内容相近度）')}</p>
          <div class="row wrap">
            <span class="badge green">估值 ${money(selected.estValue)}</span>
            <span class="badge">${esc(selected.categoryLabel)}</span>
            <span class="badge">${esc(selected.conditionLabel)}</span>
          </div>
        </div>
      </div>
    </div>

    <div class="tabs">
      <button class="active" data-pane="pair">双向匹配</button>
      <button data-pane="chain">三方交换环 <span class="badge amber" id="chain-count">…</span></button>
    </div>

    <div id="pane-pair"><div class="skeleton" style="height:120px"></div></div>
    <div id="pane-chain" class="hidden"></div>
  </div>`;

  const $ = (sel) => view.querySelector(sel);
  let chainData = null;

  view.querySelector('#my-items').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-item]');
    if (!btn) return;
    location.hash = `#/match/${btn.dataset.item}`;
  });

  view.querySelectorAll('[data-pane]').forEach((btn) => {
    btn.addEventListener('click', () => {
      view.querySelectorAll('[data-pane]').forEach((b) => b.classList.toggle('active', b === btn));
      $('#pane-pair').classList.toggle('hidden', btn.dataset.pane !== 'pair');
      $('#pane-chain').classList.toggle('hidden', btn.dataset.pane !== 'chain');
    });
  });

  async function loadPair() {
    try {
      const { data } = await api.matches(selected.id);
      if (!data.matches.length) {
        $('#pane-pair').innerHTML = emptyState('🤝', '暂时没有合适的交换对象', '可以试试三方交换环，或者过几天再来看看');
        return;
      }
      $('#pane-pair').innerHTML = `
        <p class="muted small" style="margin-bottom:12px">在 ${data.total} 件可交换闲置中选出最匹配的 ${data.matches.length} 件</p>
        <div class="stack">
          ${data.matches.map((m) => `
            <div class="match-item">
              <div>${coverHtml(m, { className: 'sm', showLabel: false })}</div>
              <div style="min-width:0">
                <a href="#/item/${m.id}" style="font-weight:650">${esc(m.title)}</a>
                <div class="muted small">${esc(m.owner.nickname)} · ${esc(m.community?.name || '')} · 估值 ${money(m.estValue)}</div>
                <div class="breakdown">
                  ${m.reasons.map((r) => `<span>${esc(r)}</span>`).join('')}
                </div>
              </div>
              <div style="display:grid;gap:8px;justify-items:center">
                <div class="ring" style="--p:${Math.round(m.matchScore)}"><span>${Math.round(m.matchScore)}</span></div>
                <button class="btn sm primary" data-offer="${m.id}">发起交换</button>
              </div>
            </div>`).join('')}
        </div>`;
      view.querySelectorAll('[data-offer]').forEach((btn) => {
        btn.addEventListener('click', () => exchangeFor(Number(btn.dataset.offer)));
      });
    } catch (err) {
      $('#pane-pair').innerHTML = emptyState('⚠️', '匹配失败', err.message);
    }
  }

  async function loadChain() {
    try {
      const { data } = await api.chains(selected.id);
      chainData = data;
      $('#chain-count').textContent = data.chains.length;
      if (!data.chains.length) {
        $('#pane-chain').innerHTML = emptyState('🔗', '没有找到三方交换环', `已搜索 ${data.searched} 件在架闲置。三方交换需要 A 想要 B 的、B 想要 C 的、C 想要 A 的才算闭环。`);
        return;
      }
      $('#pane-chain').innerHTML = `
        <p class="muted small" style="margin-bottom:12px">三方交换：三个人各自的闲置正好是对方想要的，无需两两等值也能成交</p>
        <div class="stack">
          ${data.chains.map((c, index) => `
            <div class="card pad">
              <div class="row between" style="margin-bottom:12px">
                <strong>方案 ${index + 1} · 综合得分 ${Math.round(c.score)}</strong>
                <button class="btn sm primary" data-chain="${index}">发起三方交换</button>
              </div>
              <div class="chain-flow">
                ${c.items.map((it) => `
                  <div class="chain-node">
                    <a href="#/item/${it.id}">${coverHtml(it, { showLabel: false })}</a>
                    <strong>${esc(it.title)}</strong>
                    <small>${esc(it.owner.nickname)}</small>
                  </div>`).join('<span class="chain-arrow">→</span>')}
                <span class="chain-close">闭环 ↺</span>
              </div>
              <div class="breakdown" style="margin-top:10px">
                <span>意向强度 ${(c.breakdown.intent * 100).toFixed(0)}%</span>
                <span>价值均衡 ${(c.breakdown.balance * 100).toFixed(0)}%</span>
                <span>邻居信用 ${(c.breakdown.trust * 100).toFixed(0)}%</span>
              </div>
            </div>`).join('')}
        </div>`;
      view.querySelectorAll('[data-chain]').forEach((btn) => {
        btn.addEventListener('click', () => createChain(Number(btn.dataset.chain)));
      });
    } catch (err) {
      $('#pane-chain').innerHTML = emptyState('⚠️', '交换环搜索失败', err.message);
    }
  }

  async function exchangeFor(targetId) {
    try {
      await api.createExchange({
        itemId: targetId,
        offeredItemId: selected.id,
        message: `你好，想用「${selected.title}」和你交换，方便的话约在小区里见面。`,
      });
      toast('交换意向已发送', 'ok');
      setTimeout(() => { location.hash = '#/exchanges'; }, 700);
    } catch (err) {
      toast(err.message, 'err');
    }
  }

  async function createChain(index) {
    const chain = chainData?.chains[index];
    if (!chain) return;
    const itemIds = chain.items.map((it) => it.id);
    try {
      const { data } = await api.createChain({ itemIds });
      toast('三方交换已发起，等待全体确认', 'ok');
      setTimeout(() => { location.hash = `#/chain/${data.id}`; }, 700);
    } catch (err) {
      toast(err.message, 'err');
    }
  }

  await Promise.all([loadPair(), loadChain()]);
  return undefined;
}


