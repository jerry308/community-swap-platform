import { api } from '../api.js';
import { store } from '../store.js';
import {
  CATEGORY_LABEL, CONDITION_LABEL, avatarHtml, coverHtml, emptyState, esc, fmtTime,
  levelBadge, modal, money, stars, toast,
} from '../ui.js';

export default async function renderItem({ params }) {
  const view = document.getElementById('view');
  view.innerHTML = '<div class="container section"><div class="card pad"><div class="skeleton" style="height:320px"></div></div></div>';

  let data;
  try {
    ({ data } = await api.item(params.id));
  } catch (err) {
    view.innerHTML = `<div class="container section">${emptyState('🔍', '找不到这件物品', err.message)}</div>`;
    return undefined;
  }

  const item = data.item;
  const canExchange = item.status === 'available' && !data.isMine && store.isLoggedIn();
  const pending = data.myRequest;

  view.innerHTML = `
  <div class="container section">
    <a href="#/" class="muted small">← 返回发现</a>
    <div class="detail-grid" style="margin-top:14px">
      <div>
        <div class="detail-cover">${coverHtml(item, { showLabel: false })}</div>
        <div style="margin-top:12px" class="row wrap">
          ${item.tags.map((t) => `<span class="tag"># ${esc(t)}</span>`).join('')}
        </div>
        <section class="card pad" style="margin-top:18px">
          <h3>物品描述</h3>
          <p style="white-space:pre-wrap;margin-bottom:0">${esc(item.description || '邻居没有填写更多描述。')}</p>
          <div class="divider"></div>
          <div class="row wrap muted small">
            <span>👁 ${item.viewCount} 次浏览</span>
            <span>♡ ${item.wantCount} 人想要</span>
            <span>上架于 ${fmtTime(item.createdAt)}</span>
          </div>
        </section>
      </div>

      <div class="stack">
        <section class="card pad">
          <div class="row between">
            <span class="badge green">${esc(CATEGORY_LABEL[item.category] || '其他')}</span>
            <span class="badge ${item.status === 'available' ? 'green' : 'grey'}">${esc(item.statusLabel)}</span>
          </div>
          <h1 style="font-size:23px;margin:12px 0 8px">${esc(item.title)}</h1>
          <div class="row" style="gap:10px;margin-bottom:14px">
            <span class="detail-price">${money(item.estValue)}</span>
            <span class="muted">参考估值</span>
          </div>
          <div class="item-want" style="margin-bottom:16px">
            期望交换：<b>${esc(item.expectedExchange || '不限，接受邻居的建议')}</b>
          </div>
          <div class="meta-list">
            <div><span>成色</span><span>${esc(CONDITION_LABEL[item.conditionLevel] || '—')}</span></div>
            <div><span>方式</span><span>${item.tradeMode === 'give' ? '免费赠送' : '物物交换'}</span></div>
            <div><span>所在社区</span><span>${esc(item.community?.name || '—')}</span></div>
            <div><span>交接方式</span><span>社区内当面交接</span></div>
          </div>

          ${data.isMine ? `
            <div class="row" style="margin-top:18px">
              <a class="btn primary grow" href="#/match/${item.id}">查看可换对象</a>
              <a class="btn" href="#/publish?edit=${item.id}">编辑</a>
            </div>
            <p class="muted small" style="margin:12px 0 0">这是你发布的物品，在"智能匹配"里可以看看谁想要它。</p>
          ` : `
            ${pending ? `<div class="card pad" style="margin-top:16px;background:var(--green-50);border-color:#cfe9db">
                <strong>你已发起交换</strong>
                <p class="muted small" style="margin:6px 0 10px">状态：${esc(pending.status === 'pending' ? '等待对方确认' : '已接受，待交接')}</p>
                <a class="btn sm" href="#/exchanges">查看进度</a>
              </div>` : ''}
            <div class="grid" style="display:grid;gap:10px;margin-top:18px">
              <button class="btn primary block" id="btn-exchange" ${canExchange ? '' : 'disabled'}>
                ${item.status === 'available' ? '发起交换' : '当前不可交换'}
              </button>
              <div class="row">
                <button class="btn grow" id="btn-fav">${data.favorited ? '♥ 已收藏' : '♡ 收藏'}</button>
                <button class="btn grow" id="btn-chat" ${store.isLoggedIn() ? '' : 'disabled'}>💬 联系 TA</button>
              </div>
              <button class="btn ghost sm" id="btn-report">举报该物品</button>
            </div>
            ${canExchange ? '' : `<p class="muted small" style="margin:10px 0 0">${item.status !== 'available' ? '该物品正在交换或已下架' : '登录后即可发起交换'}</p>`}
          `}
        </section>

        <section class="card pad">
          <div class="row" style="gap:12px">
            ${avatarHtml(item.owner, 'lg')}
            <div class="grow">
              <a href="#/user/${item.owner.id}" style="font-weight:700">${esc(item.owner.nickname)}</a>
              <div style="margin-top:4px">${levelBadge(item.owner.creditScore, item.owner.level)}</div>
            </div>
          </div>
          <div class="divider"></div>
          <div class="muted small">同社区邻居优先，建议在小区门岗或快递柜附近交接。</div>
        </section>
      </div>
    </div>

    ${data.similar.length ? `
    <section class="section">
      <div class="section-head"><h2>相似闲置</h2></div>
      <div class="grid-items">${data.similar.map((it) => `
        <a class="item-card" href="#/item/${it.id}">${coverHtml(it)}
          <div class="item-body"><div class="item-title">${esc(it.title)}</div>
          <div class="item-foot"><span class="price">${money(it.estValue)}</span><span class="muted">${fmtTime(it.createdAt)}</span></div></div>
        </a>`).join('')}</div>
    </section>` : ''}
  </div>`;

  const $ = (sel) => view.querySelector(sel);

  $('#btn-fav')?.addEventListener('click', async () => {
    if (!store.isLoggedIn()) return toast('请先登录', 'err');
    try {
      const res = await api.favorite(item.id);
      $('#btn-fav').textContent = res.data.favorited ? '♥ 已收藏' : '♡ 收藏';
      toast(res.data.favorited ? '已加入收藏' : '已取消收藏');
    } catch (err) { toast(err.message, 'err'); }
  });

  $('#btn-chat')?.addEventListener('click', () => {
    if (!store.isLoggedIn()) return toast('请先登录', 'err');
    openChat(item);
  });

  $('#btn-report')?.addEventListener('click', () => {
    if (!store.isLoggedIn()) return toast('请先登录', 'err');
    modal({
      title: '举报物品',
      body: `<div class="field"><label>举报原因</label>
        <select class="select" id="report-reason">
          <option value="fake">描述与实际不符</option>
          <option value="prohibited">违禁物品</option>
          <option value="spam">广告或垃圾信息</option>
          <option value="other">其他</option>
        </select></div>
        <div class="field"><label>补充说明</label>
        <textarea class="textarea" id="report-detail" placeholder="请描述具体情况，便于社区管理员核实"></textarea></div>`,
      footer: '<button class="btn" data-cancel>取消</button><button class="btn primary" data-submit>提交举报</button>',
      onMount(host, close) {
        host.querySelector('[data-cancel]').addEventListener('click', close);
        host.querySelector('[data-submit]').addEventListener('click', async () => {
          try {
            await api.reportItem(item.id, {
              targetType: 'item',
              targetId: item.id,
              reason: host.querySelector('#report-reason').value,
              detail: host.querySelector('#report-detail').value,
            });
            close(); toast('举报已提交，管理员会尽快处理', 'ok');
          } catch (err) { toast(err.message, 'err'); }
        });
      },
    });
  });

  $('#btn-exchange')?.addEventListener('click', () => openExchangeModal(item));
  return undefined;
}

async function openExchangeModal(item) {
  let mine = [];
  try {
    const { data } = await api.myItems();
    mine = data.filter((it) => it.status === 'available');
  } catch (err) { return toast(err.message, 'err'); }

  if (!mine.length) {
    modal({
      title: '还没有可交换的物品',
      body: `<p>交换需要你先发布一件闲置物品。发布后系统会自动帮你计算它和「${esc(item.title)}」的匹配度。</p>`,
      footer: '<button class="btn" data-cancel>稍后</button><a class="btn primary" href="#/publish" data-go>去发布闲置</a>',
      onMount(host, close) {
        host.querySelector('[data-cancel]').addEventListener('click', close);
        host.querySelector('[data-go]').addEventListener('click', close);
      },
    });
    return 'no-item';
  }

  modal({
    title: `用你的物品交换「${esc(item.title)}」`,
    body: `
      <div class="field">
        <label>选择你要拿出的闲置</label>
        <div class="stack" id="offer-list" style="gap:8px;max-height:240px;overflow:auto">
          ${mine.map((it, index) => `
            <label class="card pad" style="display:flex;gap:12px;align-items:center;cursor:pointer;padding:10px 12px">
              <input type="radio" name="offer" value="${it.id}" ${index === 0 ? 'checked' : ''} />
              ${coverHtml(it, { className: 'sm' })}
              <div class="grow" style="min-width:0">
                <strong style="font-size:14px">${esc(it.title)}</strong>
                <div class="muted small">${esc(it.categoryLabel)} · ${money(it.estValue)}</div>
              </div>
            </label>`).join('')}
        </div>
      </div>
      <div class="field"><label>给邻居留言</label>
        <textarea class="textarea" id="ex-message" placeholder="介绍一下物品成色、方便交接的时间……">你好，想用我的闲置换这件「${esc(item.title)}」，可以的话我们约在小区门岗见面。</textarea></div>
      <div class="form-grid">
        <div class="field"><label>交接地点</label><input class="input" id="ex-place" placeholder="例如：3 号门快递柜" /></div>
        <div class="field"><label>交接时间</label><input class="input" id="ex-time" placeholder="例如：周六上午 10:00" /></div>
      </div>
      <p class="muted small" style="margin:0">发起后对方会收到通知，接受后双方各有一次"确认完成"。</p>`,
    footer: '<button class="btn" data-cancel>取消</button><button class="btn primary" data-submit>发送交换意向</button>',
    onMount(host, close) {
      host.querySelector('[data-cancel]').addEventListener('click', close);
      host.querySelector('[data-submit]').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        const chosen = host.querySelector('input[name="offer"]:checked');
        if (!chosen) return toast('请选择一件你的物品', 'err');
        btn.disabled = true;
        try {
          await api.createExchange({
            itemId: item.id,
            offeredItemId: Number(chosen.value),
            message: host.querySelector('#ex-message').value.trim(),
            meetPlace: host.querySelector('#ex-place').value.trim(),
            meetTime: host.querySelector('#ex-time').value.trim(),
          });
          close();
          toast('交换意向已发送，等待对方确认', 'ok');
          setTimeout(() => { location.hash = '#/exchanges'; }, 600);
        } catch (err) {
          toast(err.message, 'err');
          btn.disabled = false;
        }
      });
    },
  });
  return undefined;
}

function openChat(item) {
  modal({
    title: `联系 ${esc(item.owner.nickname)}`,
    body: `
      <div class="field"><label>消息内容</label>
        <textarea class="textarea" id="chat-content" placeholder="打个招呼，说明你的交换意向">你好，我对「${esc(item.title)}」很感兴趣，方便聊聊交换吗？</textarea></div>`,
    footer: '<button class="btn" data-cancel>取消</button><button class="btn primary" data-submit>发送</button>',
    onMount(host, close) {
      host.querySelector('[data-cancel]').addEventListener('click', close);
      host.querySelector('[data-submit]').addEventListener('click', async () => {
        const content = host.querySelector('#chat-content').value.trim();
        if (!content) return toast('请输入内容', 'err');
        try {
          const res = await api.sendMessage({ toUserId: item.owner.id, itemId: item.id, content });
          close();
          toast('消息已发送', 'ok');
          location.hash = `#/messages?c=${res.data.conversationId}`;
        } catch (err) { toast(err.message, 'err'); }
      });
    },
  });
}
