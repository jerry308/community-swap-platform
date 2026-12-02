import { api } from '../api.js';
import { store } from '../store.js';
import { toast } from '../ui.js';
import { CATEGORY_ICON, CATEGORY_LABEL, emptyState, esc, itemCard, skeletonGrid } from '../ui.js';

const HINTS = [
  '用九成新山地车换一台护眼台灯',
  '想找一套 3-6 岁的儿童绘本',
  '免费送一个实木书架，自提',
  '在阳光花园附近换一个空气炸锅',
];

export default async function renderHome({ query }) {
  const view = document.getElementById('view');
  const category = query.category || '';
  const tab = query.tab || (store.isLoggedIn() ? 'recommend' : 'latest');

  view.innerHTML = `
    <section class="hero">
      <div class="container">
        <h1>让闲置，<em>换个新主人</em></h1>
        <p class="lead">邻里换连接同社区的邻居：不用快递、不谈价格，用 AI 匹配帮你找到"他正好想要你的闲置"的那一位。</p>
        <form class="nl-form" id="nl-form">
          <input id="nl-q" name="q" placeholder="用一句话说出你想换什么，例如：用山地车换一个台灯" autocomplete="off" value="${esc(query.q || '')}" />
          <button type="submit">AI 帮你找</button>
        </form>
        <div class="hero-hints">
          ${HINTS.map((h) => `<button type="button" data-hint="${esc(h)}">${esc(h)}</button>`).join('')}
        </div>
        <div class="hero-stats">
          <div><strong id="stat-items">—</strong><span>在架闲置</span></div>
          <div><strong id="stat-users">—</strong><span>社区邻居</span></div>
          <div><strong id="stat-communities">—</strong><span>覆盖社区</span></div>
          <div><strong>3 方</strong><span>交换环撮合</span></div>
        </div>
      </div>
    </section>

    <section class="section container">
      <div class="section-head">
        <div>
          <h2 id="feed-title">社区好物</h2>
          <p class="muted" id="feed-desc">同小区优先推荐，支持面交</p>
        </div>
        <div class="row">
          <a class="btn" href="#/publish">＋ 发布闲置</a>
        </div>
      </div>

      <div class="chips" id="chips">
        <button class="chip ${category === '' ? 'active' : ''}" data-cat="">全部</button>
        ${Object.entries(CATEGORY_LABEL).filter(([key]) => key !== 'other').map(([key, label]) => `
          <button class="chip ${category === key ? 'active' : ''}" data-cat="${key}">${CATEGORY_ICON[key]} ${label}</button>
        `).join('')}
      </div>

      <div class="tabs" id="tabs" style="margin-top:16px">
        <button data-tab="recommend" class="${tab === 'recommend' ? 'active' : ''}">✨ 为你推荐</button>
        <button data-tab="latest" class="${tab === 'latest' ? 'active' : ''}">🆕 最新上架</button>
        <button data-tab="hot" class="${tab === 'hot' ? 'active' : ''}">🔥 社区热门</button>
      </div>

      <div id="ai-panel"></div>
      <div id="feed">${skeletonGrid(4)}</div>
    </section>`;

  const feed = view.querySelector('#feed');
  const panel = view.querySelector('#ai-panel');
  const title = view.querySelector('#feed-title');
  const desc = view.querySelector('#feed-desc');

  loadStats();

  async function loadStats() {
    try {
      const res = await api.items({ pageSize: 1 });
      view.querySelector('#stat-items').textContent = `${res.meta?.total ?? res.data?.length ?? 0}`;
      view.querySelector('#stat-users').textContent = `${store.communities.reduce((acc, c) => acc + (c.memberCount || 0), 0) || 0}`;
      view.querySelector('#stat-communities').textContent = `${store.communities.length}`;
    } catch { /* 统计失败不阻塞主流程 */ }
  }

  async function loadFeed(kind = tab, cat = category) {
    feed.innerHTML = skeletonGrid(4);
    panel.innerHTML = '';
    try {
      if (kind === 'recommend') {
        if (!store.isLoggedIn()) {
          feed.innerHTML = emptyState('🔐', '登录后查看专属推荐', '我们会根据你的换物偏好和社区推荐闲置');
          panel.innerHTML = '<p class="muted" style="margin-bottom:12px">未登录也能浏览最新与热门；<a href="#/login" style="color:var(--green-700);font-weight:700">立即登录</a></p>';
          title.textContent = '社区好物';
          desc.textContent = '同小区优先推荐，支持面交';
          const { data } = await api.items({ sort: 'latest', pageSize: 12, category: cat });
          feed.innerHTML = data.length ? `<div class="grid-items">${data.map((it) => itemCard(it)).join('')}</div>` : emptyState('📦', '暂时没有闲置物品');
          return;
        }
        const { data } = await api.recommendations();
        title.textContent = '为你推荐';
        desc.textContent = data.coldStart ? '还没有换物记录，先看看社区人气好物' : `基于你关注的 ${data.profile.interestedCategories.length || 0} 个品类与换物偏好`;
        const list = data.items.filter((it) => !cat || it.category === cat);
        feed.innerHTML = list.length
          ? `<div class="grid-items">${list.map((it) => itemCard(it, { score: it.matchScore, reasons: it.reasons })).join('')}</div>`
          : emptyState('📦', '这个分类下暂时没有推荐', '换个分类看看');
        return;
      }
      const params = { pageSize: 12, sort: kind === 'hot' ? 'hot' : 'latest' };
      if (cat) params.category = cat;
      const { data } = await api.items(params);
      title.textContent = kind === 'hot' ? '社区热门' : '最新上架';
      desc.textContent = kind === 'hot' ? '按浏览与收藏热度排序' : '刚刚被邻居发布的闲置';
      feed.innerHTML = data.length
        ? `<div class="grid-items">${data.map((it) => itemCard(it)).join('')}</div>`
        : emptyState('📦', '暂时没有闲置物品', '成为第一个发布的人吧');
    } catch (err) {
      feed.innerHTML = emptyState('⚠️', '加载失败', err.message);
    }
  }

  async function runSearch(q) {
    if (!q.trim()) return;
    title.textContent = 'AI 找物结果';
    desc.textContent = '正在理解你的需求…';
    feed.innerHTML = skeletonGrid(4);
    panel.innerHTML = '';
    try {
      const { data } = await api.nlSearch(q);
      desc.textContent = '根据自然语言描述匹配';
      panel.innerHTML = `
        <div class="card pad" style="margin-bottom:16px;background:linear-gradient(120deg,#f2fbf6,#fff)">
          <div class="row" style="gap:10px;align-items:flex-start">
            <span style="font-size:22px">🤖</span>
            <div>
              <strong>AI 理解：</strong>${esc(data.explanation)}
              ${data.communityMatched ? `<div class="muted" style="margin-top:4px">已按社区「${esc(data.communityMatched)}」过滤</div>` : ''}
            </div>
          </div>
          ${data.suggestions.length ? `<div class="divider"></div>
            <div class="small muted" style="margin-bottom:8px">你手上有这些物品可以拿去换：</div>
            <div class="row wrap">${data.suggestions.map((s) => `<a class="tag" href="#/item/${s.item.id}">${esc(s.item.title)}</a>`).join('')}</div>` : ''}
        </div>`;
      feed.innerHTML = data.items.length
        ? `<div class="grid-items">${data.items.map((it) => itemCard(it, { score: it.matchScore, reasons: it.reasons })).join('')}</div>`
        : emptyState('🔍', '没有找到匹配的闲置', '换个说法，或者去发布一件求物信息');
    } catch (err) {
      feed.innerHTML = emptyState('⚠️', '搜索失败', err.message);
      desc.textContent = '';
    }
  }

  view.querySelector('#nl-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = view.querySelector('#nl-q').value.trim();
    if (!q) return toast('请先描述你想换的物品', 'err');
    runSearch(q);
  });

  view.querySelectorAll('[data-hint]').forEach((btn) => {
    btn.addEventListener('click', () => {
      view.querySelector('#nl-q').value = btn.dataset.hint;
      runSearch(btn.dataset.hint);
    });
  });

  view.querySelector('#chips').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-cat]');
    if (!chip) return;
    view.querySelectorAll('#chips .chip').forEach((c) => c.classList.toggle('active', c === chip));
    loadFeed(tab, chip.dataset.cat);
  });

  view.querySelector('#tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (!btn) return;
    view.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b === btn));
    loadFeed(btn.dataset.tab, category);
  });

  if (query.q) runSearch(query.q);
  else await loadFeed(tab, category);
  return undefined;
}
