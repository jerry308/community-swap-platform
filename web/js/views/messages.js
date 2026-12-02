import { api } from '../api.js';
import { store } from '../store.js';
import { avatarHtml, emptyState, esc, fmtTime, toast } from '../ui.js';

export default async function renderMessages({ query }) {
  const view = document.getElementById('view');
  if (!store.isLoggedIn()) {
    location.hash = '#/login?next=/messages';
    return undefined;
  }

  view.innerHTML = `
  <div class="container section">
    <div class="section-head">
      <div><h2>消息</h2><p class="muted">和邻居沟通交接细节，交换更顺畅</p></div>
    </div>
    <div class="card chat-layout">
      <div class="conv-list" id="conv-list"><div class="skeleton" style="height:100px;margin:12px"></div></div>
      <div class="chat-panel" id="chat-panel">
        ${emptyState('💬', '选择一个会话', '左侧列表里是和你沟通过的邻居')}
      </div>
    </div>
  </div>`;

  const $ = (sel) => view.querySelector(sel);
  let conversations = [];
  let activeId = query.c ? Number(query.c) : null;
  let pollTimer = null;
  let lastMessageId = 0;

  async function loadConversations() {
    try {
      const { data } = await api.conversations();
      conversations = data;
      if (!activeId && data.length) activeId = data[0].id;
      renderList();
      if (activeId) await openConversation(activeId, { silent: true });
    } catch (err) {
      $('#conv-list').innerHTML = `<p class="muted" style="padding:16px">${esc(err.message)}</p>`;
    }
  }

  function renderList() {
    if (!conversations.length) {
      $('#conv-list').innerHTML = emptyState('📭', '还没有会话', '在物品详情页点"联系 TA"开始聊天');
      return;
    }
    $('#conv-list').innerHTML = conversations.map((c) => `
      <div class="conv ${c.id === activeId ? 'active' : ''}" data-conv="${c.id}">
        ${avatarHtml({ nickname: c.other.nickname })}
        <div class="grow">
          <div class="row between"><strong>${esc(c.other.nickname)}</strong>
            ${c.unread ? `<span class="badge red">${c.unread}</span>` : `<span class="muted" style="font-size:11px">${fmtTime(c.lastAt)}</span>`}
          </div>
          <p>${esc(c.lastMessage || '开始聊天吧')}</p>
        </div>
      </div>`).join('');

    $('#conv-list').querySelectorAll('[data-conv]').forEach((node) => {
      node.addEventListener('click', () => openConversation(Number(node.dataset.conv)));
    });
  }

  async function openConversation(id, { silent = false } = {}) {
    activeId = id;
    $('#conv-list').querySelectorAll('.conv').forEach((n) => n.classList.toggle('active', Number(n.dataset.conv) === id));
    const conv = conversations.find((c) => c.id === id);
    if (!conv) return;

    try {
      const { data: messages } = await api.messages(id);
      const last = messages.at(-1);
      if (silent && last && last.id === lastMessageId) return;
      lastMessageId = last?.id || 0;

      $('#chat-panel').innerHTML = `
        <div class="chat-head row between">
          <div class="row" style="gap:10px">
            ${avatarHtml({ nickname: conv.other.nickname })}
            <div>
              <strong>${esc(conv.other.nickname)}</strong>
              <div class="muted" style="font-size:12px">${conv.item ? `关于「${esc(conv.item.title)}」` : '邻居私信'}</div>
            </div>
          </div>
          ${conv.item ? `<a class="btn sm" href="#/item/${conv.item.id}">查看物品</a>` : ''}
        </div>
        <div class="chat-body" id="chat-body">
          ${messages.length ? messages.map((m) => `
            <div class="bubble ${m.senderId === store.user.id ? 'mine' : ''}">
              ${esc(m.content)}
              <time>${fmtTime(m.createdAt)}</time>
            </div>`).join('') : '<p class="muted small" style="text-align:center">还没有消息，打个招呼吧</p>'}
        </div>
        <form class="chat-input" id="chat-form">
          <input class="input" id="chat-text" placeholder="输入消息…" autocomplete="off" maxlength="1000" />
          <button class="btn primary" type="submit">发送</button>
        </form>`;

      const body = $('#chat-body');
      body.scrollTop = body.scrollHeight;

      $('#chat-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const input = $('#chat-text');
        const content = input.value.trim();
        if (!content) return;
        input.value = '';
        try {
          const res = await api.sendMessage({ conversationId: id, content });
          const msg = res.data.message;
          body.insertAdjacentHTML('beforeend', `
            <div class="bubble mine">${esc(msg.content)}<time>${fmtTime(msg.createdAt)}</time></div>`);
          body.scrollTop = body.scrollHeight;
          lastMessageId = msg.id;
          const target = conversations.find((c) => c.id === id);
          if (target) { target.lastMessage = content; target.lastAt = msg.createdAt; }
          renderList();
        } catch (err) { toast(err.message, 'err'); }
      });
      store.refreshNotifications().catch(() => {});
    } catch (err) {
      $('#chat-panel').innerHTML = emptyState('⚠️', '会话加载失败', err.message);
    }
  }

  await loadConversations();

  pollTimer = setInterval(async () => {
    try {
      const { data } = await api.conversations();
      conversations = data;
      renderList();
      if (activeId && !document.hidden) await openConversation(activeId, { silent: true });
    } catch { /* 轮询失败静默 */ }
  }, 8000);

  return () => { if (pollTimer) clearInterval(pollTimer); };
}
