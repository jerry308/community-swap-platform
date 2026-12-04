process.env.NODE_ENV = 'test';

/**
 * 测试引导：每个测试文件独占一个内存数据库，避免相互污染。
 * 所有服务端模块在设置 NODE_ENV 之后动态导入，保证日志输出被关闭。
 */
export async function bootApp({ seed = true } = {}) {
  const { openDb, setDb, closeDb } = await import('../../server/db/index.js');
  const { seedAll } = await import('../../server/db/seed.js');
  const { createApp } = await import('../../server/app.js');

  const db = openDb(':memory:');
  setDb(db);
  if (seed) seedAll(db);

  const app = createApp();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  return {
    db,
    base,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      closeDb();
    },
  };
}

export async function api(base, path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { json = { raw: text }; }
  return { status: res.status, body: json };
}

/** 常用便捷封装 */
export async function login(base, username, password = '123456') {
  const res = await api(base, '/auth/login', { method: 'POST', body: { username, password } });
  if (res.status !== 200) throw new Error(`login failed for ${username}: ${JSON.stringify(res.body)}`);
  return res.body.data.token;
}

export async function register(base, suffix, extra = {}) {
  const username = `t_${suffix}`;
  const res = await api(base, '/auth/register', {
    method: 'POST',
    body: {
      username,
      password: 'test1234',
      nickname: `测试${suffix}`,
      communityId: 1,
      building: '9 号楼',
      room: '101',
      ...extra,
    },
  });
  if (res.status !== 201) throw new Error(`register failed: ${JSON.stringify(res.body)}`);
  return { token: res.body.data.token, user: res.body.data.user };
}
