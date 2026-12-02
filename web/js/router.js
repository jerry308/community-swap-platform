/** 基于 hash 的轻量路由：支持参数占位与查询串 */
const routes = [];
let fallback = null;
let currentCleanup = null;

export function route(pattern, handler, { auth = false } = {}) {
  const keys = [];
  const source = pattern.replace(/:([A-Za-z0-9_]+)/g, (_, key) => {
    keys.push(key);
    return '([^/]+)';
  });
  routes.push({ re: new RegExp(`^${source}$`), keys, handler, auth });
}

export function setFallback(handler) {
  fallback = handler;
}

export function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, search = ''] = raw.split('?');
  return { path: path || '/', query: Object.fromEntries(new URLSearchParams(search)) };
}

export function navigate(to) {
  if (location.hash === `#${to}`) resolve();
  else location.hash = to;
}

export async function resolve() {
  const { path, query } = parseHash();
  const matched = routes
    .map((r) => ({ r, m: r.re.exec(path) }))
    .find((x) => x.m);

  const view = document.getElementById('view');
  if (currentCleanup && typeof currentCleanup === 'function') currentCleanup();
  currentCleanup = null;

  if (!matched) {
    if (fallback) return fallback({ path, query });
    view.innerHTML = '<div class="container section"><div class="empty"><span class="icon">🧭</span><h3>页面不存在</h3><p class="muted">请检查地址是否正确</p></div></div>';
    return undefined;
  }

  const params = {};
  matched.r.keys.forEach((key, index) => { params[key] = decodeURIComponent(matched.m[index + 1]); });

  const seg = `/${(path.split('/')[1] || '')}`;
  const NAV_OF_SEGMENT = {
    '/': 'home', '/publish': 'publish', '/exchanges': 'exchanges', '/chain': 'exchanges',
    '/messages': 'messages', '/me': 'me', '/user': 'me', '/admin': 'admin',
  };
  const activeNav = NAV_OF_SEGMENT[seg];
  document.querySelectorAll('[data-nav]').forEach((a) => {
    a.classList.toggle('active', a.dataset.nav === activeNav);
  });

  view.scrollTop = 0;
  window.scrollTo({ top: 0, behavior: 'instant' });
  try {
    const cleanup = await matched.r.handler({ path, query, params });
    if (typeof cleanup === 'function') currentCleanup = cleanup;
  } catch (err) {
    console.error('[route]', err);
    view.innerHTML = `<div class="container section"><div class="empty"><span class="icon">⚠️</span>
      <h3>页面加载失败</h3><p class="muted">${err.message || '未知错误'}</p></div></div>`;
  }
  return undefined;
}

export function startRouter() {
  window.addEventListener('hashchange', resolve);
  resolve();
}
