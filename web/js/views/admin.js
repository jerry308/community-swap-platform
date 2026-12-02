import { api } from '../api.js';
import { store } from '../store.js';
import { CATEGORY_LABEL, avatarHtml, coverHtml, emptyState, esc, fmtTime, modal, toast } from '../ui.js';

const STATUS_TEXT = { available: '在架', reserved: '交换中', exchanged: '已交换', offline: '已下架', pending_review: '待审核' };
const REASON_TEXT = { fake: '描述不实', prohibited: '违禁物品', harassment: '骚扰', spam: '广告/垃圾', other: '其他' };
const EX_STATUS = { pending: '待确认', accepted: '待交接', completed: '已完成', rejected: '已拒绝', cancelled: '已取消' };

export default async function renderAdmin({ query }) {
  const view = document.getElementById('view');
  if (!store.isLoggedIn()) {
    location.hash = '#/login?next=/admin';
    return undefined;
  }
  if (!store.isAdmin()) {
    view.innerHTML = `<div class="container section">${emptyState('🚫', '没有访问权限', '运营看板仅对社区管理员与平台运营开放')}</div>`;
    return undefined;
  }

  const tab = query.tab || 'overview';
  view.innerHTML = `
  <div class="container section">
    <div class="section-head">
      <div><h2>社区运营台</h2><p class="muted">内容审核、举报处理与社区数据看板</p></div>
      <span class="badge blue">${store.user.role === 'platform_admin' ? '平台运营' : '社区管理员'}</span>
    </div>
    <div class="tabs" id="tabs">
      <button data-tab="overview" class="${tab === 'overview' ? 'active' : ''}">数据看板</button>
      <button data-tab="audit" class="${tab === 'audit' ? 'active' : ''}">物品审核 <span class="badge amber" id="audit-count"></span></button>
      <button data-tab="reports" class="${tab === 'reports' ? 'active' : ''}">举报处理 <span class="badge red" id="report-count"></span></button>
      <button data-tab="users" class="${tab === 'users' ? 'active' : ''}">邻居列表</button>
    </div>
    <div id="pane"><div class="skeleton" style="height:200px"></div></div>
  </div>`;

  const pane = view.querySelector('#pane');

  view.querySelector('#tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (!btn) return;
    view.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b === btn));
    renderPane(btn.dataset.tab);
  });

  function bar(label, value, max, suffix = '') {
    return `<div class="bar-row">
      <span class="muted">${esc(label)}</span>
      <div class="bar"><i style="width:${max ? Math.round((value / max) * 100) : 0}%"></i></div>
      <b>${value}${suffix}</b>
    </div>`;
  }

  async function renderPane(name) {
    pane.innerHTML = '<div class="skeleton" style="height:200px"></div>';
    try {
      if (name === 'overview') {
        const { data } = await api.adminStats();
        const o = data.overview;
        view.querySelector('#audit-count').textContent = o.pendingReview || '';
        view.querySelector('#report-count').textContent = o.pendingReports || '';
        const maxCat = Math.max(...data.categories.map((c) => c.c), 1);
        pane.innerHTML = `
          <div class="stat-grid" style="margin-bottom:18px">
            <div class="stat"><b>${o.users}</b><span>注册邻居</span></div>
            <div class="stat"><b>${o.items}</b><span>闲置物品</span></div>
            <div class="stat"><b>${o.exchanges}</b><span>交换单</span></div>
            <div class="stat"><b>${o.completionRate}%</b><span>交换完成率</span></div>
            <div class="stat"><b>${o.activeChains}</b><span>进行中交换环</span></div>
            <div class="stat"><b>${o.pendingReports}</b><span>待处理举报</span></div>
          </div>
          <div class="grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:18px">
            <div class="card pad">
              <h3>物品类别分布</h3>
              ${data.categories.map((c) => bar(CATEGORY_LABEL[c.category] || c.category, c.c, maxCat)).join('')}
            </div>
            <div class="card pad">
              <h3>信用分层</h3>
              ${data.creditBuckets.map((b) => bar(b.label, b.count, Math.max(...data.creditBuckets.map((x) => x.count), 1))).join('')}
              <div class="divider"></div>
              <h3>近 7 天新增</h3>
              ${data.weekly.length ? data.weekly.map((w) => bar(w.day.slice(5), w.c, Math.max(...data.weekly.map((x) => x.c), 1))).join('') : '<p class="muted small">近 7 天没有新增物品</p>'}
            </div>
            <div class="card pad">
              <h3>物品状态</h3>
              ${data.itemsByStatus.map((s) => `<div class="row between" style="padding:8px 0;border-bottom:1px dashed var(--line)">
                <span>${esc(STATUS_TEXT[s.status] || s.status)}</span><b>${s.c}</b></div>`).join('')}
              <div class="divider"></div>
              <h3>交换单状态</h3>
              ${data.exchangesByStatus.map((s) => `<div class="row between" style="padding:8px 0;border-bottom:1px dashed var(--line)">
                <span>${esc(EX_STATUS[s.status] || s.status)}</span><b>${s.c}</b></div>`).join('')}
            </div>
          </div>`;
      } else if (name === 'audit') {
        const { data } = await api.adminItems();
        const pending = data.filter((it) => it.status === 'pending_review');
        view.querySelector('#audit-count').textContent = pending.length || '';
        pane.innerHTML = `
          <p class="muted small">共 ${pending.length} 件待审核物品，审核通过后自动上架</p>
          ${pending.length ? `<div class="card">
            ${pending.map((it) => `
              <div class="exchange-row">
                <div class="row" style="gap:12px;align-items:flex-start">
                  <div style="width:70px;flex-shrink:0">${coverHtml(it, { showLabel: false })}</div>
                  <div>
                    <a href="#/item/${it.id}" style="font-weight:650">${esc(it.title)}</a>
                    <p class="muted small" style="margin:4px 0">${esc(it.description.slice(0, 80))}</p>
                    <div class="row wrap muted" style="font-size:12px;gap:8px">
                      <span>${esc(it.owner.nickname)}</span><span>${esc(it.categoryLabel)}</span><span>${fmtTime(it.createdAt)}</span>
                    </div>
                  </div>
                </div>
                <div class="row" style="gap:8px">
                  <button class="btn sm primary" data-audit="${it.id}" data-status="available">通过</button>
                  <button class="btn sm danger" data-audit="${it.id}" data-status="offline">驳回</button>
                </div>
              </div>`).join('')}
          </div>` : emptyState('✅', '没有待审核内容', '社区内容目前都很健康')}`;
        pane.querySelectorAll('[data-audit]').forEach((btn) => {
          btn.addEventListener('click', () => audit(Number(btn.dataset.audit), btn.dataset.status));
        });
      } else if (name === 'reports') {
        const { data } = await api.adminReports('all');
        const pending = data.filter((r) => r.status === 'pending');
        view.querySelector('#report-count').textContent = pending.length || '';
        pane.innerHTML = data.length ? `<div class="card">
          ${data.map((r) => `
            <div class="exchange-row">
              <div>
                <div class="row wrap" style="gap:8px">
                  <span class="badge ${r.status === 'pending' ? 'red' : 'grey'}">${r.status === 'pending' ? '待处理' : r.status === 'resolved' ? '已处理' : '未通过'}</span>
                  <strong>${esc(REASON_TEXT[r.reason] || r.reason)}</strong>
                  <span class="muted small">${fmtTime(r.createdAt)} · 举报人 ${esc(r.reporter.nickname)}</span>
                </div>
                <p class="small" style="margin:6px 0">${esc(r.detail || '（无补充说明）')}</p>
                <div class="muted small">被举报：${r.target ? esc(r.target.title || r.target.nickname) : '对象已删除'}</div>
              </div>
              ${r.status === 'pending' ? `<div class="row" style="gap:8px">
                <button class="btn sm primary" data-handle="${r.id}" data-status="resolved">违规成立</button>
                <button class="btn sm" data-handle="${r.id}" data-status="rejected">不成立</button>
              </div>` : '<span class="muted small">已处理</span>'}
            </div>`).join('')}
        </div>` : emptyState('🛡', '暂无举报记录');
        pane.querySelectorAll('[data-handle]').forEach((btn) => {
          btn.addEventListener('click', () => handleReport(Number(btn.dataset.handle), btn.dataset.status));
        });
      } else {
        const { data: users } = await api.adminUsers();
        pane.innerHTML = `<div class="card" style="overflow:auto"><table class="table">
          <thead><tr><th>邻居</th><th>社区</th><th>信用分</th><th>成交</th><th>好评</th><th>物品</th><th>角色</th></tr></thead>
          <tbody>${users.map((u) => `<tr>
            <td><div class="row" style="gap:8px">${avatarHtml({ nickname: u.nickname }, 'sm')}<span>${esc(u.nickname)}</span></div></td>
            <td>${esc(u.communityName || '—')}</td>
            <td><b>${u.creditScore}</b></td>
            <td>${u.exchangeCount}</td>
            <td>${u.goodReviewCount}</td>
            <td>${u.itemCount ?? '—'}</td>
            <td>${u.role === 'platform_admin' ? '平台运营' : u.role === 'community_admin' ? '社区管理员' : '居民'}</td>
          </tr>`).join('')}</tbody></table></div>`;
      }
    } catch (err) {
      pane.innerHTML = emptyState('⚠️', '加载失败', err.message);
    }
  }

  async function audit(id, status) {
    modal({
      title: status === 'available' ? '审核通过' : '驳回物品',
      body: `<div class="field"><label>审核意见（会通知发布者）</label>
        <textarea class="textarea" id="audit-note" placeholder="例如：物品照片与描述一致，予以通过"></textarea></div>`,
      footer: '<button class="btn" data-cancel>取消</button><button class="btn primary" data-ok>确认</button>',
      onMount(host, close) {
        host.querySelector('[data-cancel]').addEventListener('click', close);
        host.querySelector('[data-ok]').addEventListener('click', async () => {
          try {
            await api.adminAudit(id, { status, note: host.querySelector('#audit-note').value.trim() });
            close(); toast('审核完成', 'ok'); renderPane('audit');
          } catch (err) { toast(err.message, 'err'); }
        });
      },
    });
  }

  async function handleReport(id, status) {
    modal({
      title: status === 'resolved' ? '确认违规成立' : '标记为不成立',
      body: `<p class="muted small">${status === 'resolved'
        ? '将下架被举报物品并对发布者扣除信用分，操作会通知双方。'
        : '举报不成立，物品继续正常展示。'}</p>
        <div class="field"><label>处理说明</label><textarea class="textarea" id="handle-note" placeholder="记录处理依据"></textarea></div>`,
      footer: '<button class="btn" data-cancel>取消</button><button class="btn primary" data-ok>提交</button>',
      onMount(host, close) {
        host.querySelector('[data-cancel]').addEventListener('click', close);
        host.querySelector('[data-ok]').addEventListener('click', async () => {
          try {
            await api.adminHandleReport(id, { status, note: host.querySelector('#handle-note').value.trim() });
            close(); toast('已处理', 'ok'); renderPane('reports');
          } catch (err) { toast(err.message, 'err'); }
        });
      },
    });
  }

  await renderPane(tab);
  return undefined;
}

