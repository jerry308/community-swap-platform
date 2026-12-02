/** 视图工具库：模板、格式化、通用组件、弹窗与提示 */
export const esc = (value) => String(value ?? '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#39;');

export const CATEGORY_LABEL = {
  book: '图书', digital: '数码', furniture: '家具', appliance: '家电', clothing: '服饰',
  toy: '玩具', sports: '运动户外', tool: '工具', kitchen: '厨具', plant: '绿植', other: '其他',
};

export const CATEGORY_ICON = {
  book: '📚', digital: '💻', furniture: '🪑', appliance: '🍳', clothing: '👕',
  toy: '🧸', sports: '🚲', tool: '🔧', kitchen: '🍲', plant: '🌿', other: '📦',
};

export const CONDITION_LABEL = { new: '全新未拆', like_new: '九成新', good: '七成新', fair: '正常使用痕迹' };
export const STATUS_LABEL = {
  available: '可交换', reserved: '交换中', exchanged: '已交换', offline: '已下架', pending_review: '待审核',
};
export const EXCHANGE_STATUS = {
  pending: { text: '待确认', cls: 'amber' },
  accepted: { text: '待交接', cls: 'blue' },
  completed: { text: '已完成', cls: 'green' },
  rejected: { text: '已拒绝', cls: 'grey' },
  cancelled: { text: '已取消', cls: 'grey' },
};

export function fmtTime(iso) {
  if (!iso) return '';
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return '';
  const diff = Date.now() - time;
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour} 小时前`;
  const day = Math.floor(hour / 24);
  if (day < 30) return `${day} 天前`;
  const d = new Date(time);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const money = (n) => (Number(n) > 0 ? `¥${Number(n)}` : '面议');
const hue = (text) => {
  let h = 0;
  for (const ch of String(text)) h = (h * 31 + ch.codePointAt(0)) % 360;
  return h;
};

/** 物品封面：无图时用类别色块 + 图标，保持视觉一致 */
export function coverHtml(item, { className = '', showLabel = true } = {}) {
  if (item?.cover) {
    return `<div class="cover ${className}"><img src="${esc(item.cover)}" alt="${esc(item.title)}" loading="lazy" /></div>`;
  }
  const h = 120 + (hue(item?.category + (item?.title || '')) % 120);
  const icon = CATEGORY_ICON[item?.category] || '📦';
  return `<div class="cover ${className}" style="--h:${h}">
    <span>${icon}</span>
    ${showLabel ? `<span class="cover-label">${esc(CATEGORY_LABEL[item?.category] || '其他')}</span>` : ''}
  </div>`;
}

export function avatarHtml(user, size = '') {
  if (user?.avatar) return `<span class="avatar ${size}"><img src="${esc(user.avatar)}" alt="" /></span>`;
  const name = user?.nickname || '邻';
  return `<span class="avatar ${size}">${esc(name.slice(0, 1))}</span>`;
}

export function levelBadge(score, level) {
  const cls = level?.badge || 'bronze';
  const name = level?.name || '普通邻居';
  return `<span class="badge ${cls}">${esc(name)} ${score} 分</span>`;
}

export function stars(rating = 0) {
  const full = Math.round(rating);
  return `<span title="${rating} 星">${'★'.repeat(full)}${'☆'.repeat(Math.max(0, 5 - full))}</span>`;
}

export function itemCard(item, { score = null, reasons = [] } = {}) {
  const statusBadge = item.status !== 'available'
    ? `<span class="badge ${item.status === 'pending_review' ? 'amber' : 'grey'}">${esc(STATUS_LABEL[item.status] || item.status)}</span>`
    : '';
  return `
  <a class="item-card" href="#/item/${item.id}">
    ${score != null ? `<span class="score-pill">匹配 ${Math.round(score)}</span>` : ''}
    ${coverHtml(item)}
    <div class="item-body">
      <div class="item-title">${esc(item.title)}</div>
      <div class="item-meta">
        ${avatarHtml({ nickname: item.owner.nickname }, 'sm')}
        <span>${esc(item.owner.nickname)}</span>
        <span>·</span>
        <span>${esc(item.community?.name || '社区')}</span>
        ${statusBadge}
      </div>
      ${item.expectedExchange ? `<div class="item-want">想换 <b>${esc(item.expectedExchange)}</b></div>` : ''}
      <div class="item-foot">
        <span class="price">${money(item.estValue)}<small>估值</small></span>
        <span class="muted">${fmtTime(item.createdAt)}</span>
      </div>
      ${reasons.length ? `<div class="breakdown">${reasons.slice(0, 2).map((r) => `<span>${esc(r)}</span>`).join('')}</div>` : ''}
    </div>
  </a>`;
}

export function emptyState(icon, title, desc = '') {
  return `<div class="empty"><span class="icon">${icon}</span><h3>${esc(title)}</h3>${desc ? `<p class="muted">${esc(desc)}</p>` : ''}</div>`;
}

export function skeletonGrid(n = 6) {
  return `<div class="grid-items">${Array.from({ length: n }, () => `
    <div class="item-card"><div class="skeleton" style="aspect-ratio:4/3"></div>
    <div class="item-body"><div class="skeleton" style="height:16px;width:80%"></div>
    <div class="skeleton" style="height:12px;width:50%"></div></div></div>`).join('')}</div>`;
}

/* -------------------------------------------------------------- 提示条 */
export function toast(message, type = '') {
  const host = document.getElementById('toast-host');
  const node = document.createElement('div');
  node.className = `toast ${type}`;
  node.textContent = message;
  host.appendChild(node);
  setTimeout(() => node.remove(), 2600);
}

/* ---------------------------------------------------------------- 弹窗 */
export function modal({ title, body, footer = '', onMount }) {
  const host = document.getElementById('modal-host');
  host.innerHTML = `
    <div class="modal-mask">
      <div class="modal" role="dialog" aria-modal="true">
        <header><h3>${esc(title)}</h3><button class="x-btn" data-close aria-label="关闭">×</button></header>
        <div class="body">${body}</div>
        ${footer ? `<footer>${footer}</footer>` : ''}
      </div>
    </div>`;
  const close = () => { host.innerHTML = ''; };
  host.querySelector('[data-close]').addEventListener('click', close);
  host.querySelector('.modal-mask').addEventListener('click', (e) => {
    if (e.target.classList.contains('modal-mask')) close();
  });
  onMount?.(host, close);
  return close;
}

export function confirmDialog(text, { okText = '确定', danger = false } = {}) {
  return new Promise((resolve) => {
    const close = modal({
      title: '请确认',
      body: `<p style="margin:0">${esc(text)}</p>`,
      footer: `<button class="btn" data-cancel>取消</button>
               <button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(okText)}</button>`,
      onMount(host, closeFn) {
        host.querySelector('[data-cancel]').addEventListener('click', () => { closeFn(); resolve(false); });
        host.querySelector('[data-ok]').addEventListener('click', () => { closeFn(); resolve(true); });
        host.querySelector('[data-close]').addEventListener('click', () => resolve(false));
      },
    });
    // 点击遮罩关闭视为取消
    document.querySelector('.modal-mask')?.addEventListener('click', (e) => {
      if (e.target.classList.contains('modal-mask')) resolve(false);
    });
    void close;
  });
}

/** 表单值收集辅助 */
export function formData(form) {
  const data = {};
  for (const [key, value] of new FormData(form).entries()) {
    data[key] = typeof value === 'string' ? value.trim() : value;
  }
  return data;
}

export function debounce(fn, wait = 300) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export const qs = (sel, root = document) => root.querySelector(sel);
