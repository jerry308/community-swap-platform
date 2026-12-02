import { store } from './store.js';
import { route, setFallback, startRouter, navigate } from './router.js';
import { avatarHtml, emptyState, esc, levelBadge, toast } from './ui.js';

import renderHome from './views/home.js';
import renderItem from './views/item.js';
import renderPublish from './views/publish.js';
import renderMatch from './views/match.js';
import renderExchanges from './views/exchanges.js';
import renderChain from './views/chain.js';
import renderMessages from './views/messages.js';
import renderProfile from './views/profile.js';
import renderAdmin from './views/admin.js';
import renderAuth from './views/auth.js';

/* ------------------------------------------------------------- 顶栏用户区 */
function paintUserArea() {
  const area = document.getElementById('user-area');
  const adminLink = document.querySelector('[data-admin]');
  const dot = document.getElementById('msg-dot');

  if (adminLink) adminLink.hidden = !store.isAdmin();
  if (dot) dot.hidden = !(store.notifications.unread > 0);

  if (!store.user) {
    area.innerHTML = `
      <a class="btn sm" href="#/login">登录</a>
      <a class="btn sm primary" href="#/register">注册</a>`;
    return;
  }

  area.innerHTML = `
    <a class="row" href="#/me" style="gap:8px" title="个人中心">
      ${avatarHtml(store.user)}
      <span class="small" style="font-weight:600">${esc(store.user.nickname)}</span>
    </a>
    <button class="btn sm ghost" id="btn-logout" title="退出登录">退出</button>`;

  document.getElementById('btn-logout').addEventListener('click', () => {
    store.logout();
    toast('已退出登录');
    navigate('/');
  });
}

/* --------------------------------------------------------------- 全局搜索 */
function bindGlobalSearch() {
  const form = document.getElementById('global-search');
  const input = document.getElementById('global-q');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return;
    location.hash = `#/?q=${encodeURIComponent(q)}`;
  });
}

/* ------------------------------------------------------------------- 路由 */
function bindRoutes() {
  route('/', renderHome);
  route('/item/:id', renderItem);
  route('/publish', renderPublish);
  route('/match', renderMatch);
  route('/match/:itemId', renderMatch);
  route('/exchanges', renderExchanges);
  route('/chain/:id', renderChain);
  route('/messages', renderMessages);
  route('/me', renderProfile);
  route('/user/:id', renderProfile);
  route('/admin', renderAdmin);
  route('/login', renderAuth);
  route('/register', renderAuth);

  setFallback(() => {
    document.getElementById('view').innerHTML = `
      <div class="container section">${emptyState('🧭', '页面不存在', '地址可能有误，返回首页看看吧')}
      <div style="text-align:center"><a class="btn primary" href="#/">回到首页</a></div></div>`;
  });
}

/* ------------------------------------------------------------------- 启动 */
async function boot() {
  bindGlobalSearch();

  store.subscribe((event) => {
    if (['boot', 'login', 'logout', 'user', 'notifications'].includes(event)) paintUserArea();
  });

  document.addEventListener('auth:expired', () => {
    toast('登录已过期，请重新登录', 'err');
    store.logout();
    navigate('/login');
  });

  bindRoutes();

  try {
    await store.bootstrap();
  } catch (err) {
    console.error('[boot]', err);
    toast('初始化失败，请确认服务已启动', 'err');
  }

  startRouter();

  if (store.isLoggedIn()) {
    store.refreshNotifications().catch(() => {});
  }
  paintUserArea();

  // 全局注入的小提示：演示数据指纹
  if (!localStorage.getItem('linlihuan_seen')) {
    localStorage.setItem('linlihuan_seen', '1');
    setTimeout(() => {
      if (!store.isLoggedIn()) toast('演示账号：taixin / 123456，登录后可体验完整交换流程');
    }, 1200);
  }
}

void levelBadge;
boot();
