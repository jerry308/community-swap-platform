import { api } from '../api.js';
import { store } from '../store.js';
import { emptyState, esc, toast } from '../ui.js';

const DEMO = [
  { username: 'taixin', label: '邰新（阳光花园 · 银牌邻居）' },
  { username: 'diaoyuhao', label: '刁玉豪（阳光花园 · 金牌邻居）' },
  { username: 'fuchenglin', label: '付成林（翠湖名邸 · 银牌邻居）' },
  { username: 'majundong', label: '马骏东（翠湖名邸 · 普通邻居）' },
  { username: 'admin', label: '平台运营员（运营台权限）' },
];

export default async function renderAuth({ path, query }) {
  const view = document.getElementById('view');
  const isRegister = path === '/register';
  const next = query.next || '/';
  const communities = store.communities.length ? store.communities : (await api.communities()).data;

  view.innerHTML = `
  <div class="auth-wrap">
    <div class="auth-card">
      <h1>${isRegister ? '加入邻里换' : '欢迎回来'}</h1>
      <p class="muted">${isRegister ? '选择你所在的社区，开始和邻居换物' : '登录后即可发布闲置、发起智能匹配'}</p>

      <form id="auth-form" style="margin-top:20px" novalidate>
        ${isRegister ? `
          <div class="field"><label for="a-nick">昵称</label>
            <input class="input" id="a-nick" name="nickname" placeholder="邻居们怎么称呼你" maxlength="20" required /></div>
        ` : ''}
        <div class="field"><label for="a-user">用户名</label>
          <input class="input" id="a-user" name="username" placeholder="3-20 位字母、数字或下划线" autocomplete="username" required /></div>
        <div class="field"><label for="a-pass">密码</label>
          <input class="input" id="a-pass" name="password" type="password" placeholder="至少 6 位" autocomplete="${isRegister ? 'new-password' : 'current-password'}" required /></div>
        ${isRegister ? `
          <div class="field"><label for="a-community">所在社区</label>
            <select class="select" id="a-community" name="communityId">
              ${communities.map((c) => `<option value="${c.id}">${esc(c.name)} · ${esc(c.district)}</option>`).join('')}
            </select></div>
          <div class="form-grid">
            <div class="field"><label for="a-building">楼栋</label><input class="input" id="a-building" name="building" placeholder="例如：3 号楼" maxlength="20" /></div>
            <div class="field"><label for="a-room">房号</label><input class="input" id="a-room" name="room" placeholder="例如：502" maxlength="20" /></div>
          </div>
          <div class="field"><label for="a-invite">社区邀请码 <span class="muted">（可选）</span></label>
            <input class="input" id="a-invite" name="inviteCode" placeholder="SUN123 / CUHU88 / HEYUAN" maxlength="12" /></div>
        ` : ''}
        <button class="btn primary block" type="submit" id="submit-btn">${isRegister ? '注册并进入' : '登录'}</button>
      </form>

      ${isRegister ? '' : `<div class="demo-accounts">
        <span>演示账号（密码均为 123456）</span>
        ${DEMO.map((d) => `<button type="button" data-demo="${d.username}">${esc(d.label)}</button>`).join('')}
      </div>`}

      <div class="auth-switch">
        ${isRegister
    ? '已有账号？<a href="#/login">直接登录</a>'
    : '还没有账号？<a href="#/register">注册一个</a>'}
      </div>
    </div>
  </div>`;

  const form = view.querySelector('#auth-form');

  view.querySelectorAll('[data-demo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      view.querySelector('#a-user').value = btn.dataset.demo;
      view.querySelector('#a-pass').value = '123456';
      form.requestSubmit();
    });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = view.querySelector('#submit-btn');
    const username = view.querySelector('#a-user').value.trim();
    const password = view.querySelector('#a-pass').value;
    if (!username || !password) return toast('请填写用户名和密码', 'err');

    btn.disabled = true;
    try {
      if (isRegister) {
        const nickname = view.querySelector('#a-nick').value.trim();
        if (!nickname) throw new Error('请填写昵称');
        await store.register({
          username,
          password,
          nickname,
          communityId: Number(view.querySelector('#a-community').value),
          building: view.querySelector('#a-building').value.trim(),
          room: view.querySelector('#a-room').value.trim(),
          inviteCode: view.querySelector('#a-invite').value.trim() || undefined,
        });
        toast('注册成功，欢迎加入邻里换', 'ok');
      } else {
        await store.login(username, password);
        toast(`欢迎回来，${store.user.nickname}`, 'ok');
      }
      location.hash = next.startsWith('/') ? `#${next}` : '#/';
    } catch (err) {
      toast(err.message || '操作失败', 'err');
      btn.disabled = false;
    }
  });

  void emptyState;
  return undefined;
}
