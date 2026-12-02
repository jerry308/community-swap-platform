/** 统一 API 客户端：注入令牌、解包 { data }、把错误转成可读异常 */
const TOKEN_KEY = 'linlihuan_token';

export const session = {
  token: localStorage.getItem(TOKEN_KEY) || '',
};

export function setToken(token) {
  session.token = token || '';
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request(path, { method = 'GET', body, query } = {}) {
  let url = `/api${path}`;
  if (query) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') params.append(key, value);
    }
    const qs = params.toString();
    if (qs) url += `?${qs}`;
  }

  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (session.token) headers.Authorization = `Bearer ${session.token}`;

  let res;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'NETWORK', '网络连接失败，请确认服务已启动');
  }

  const text = await res.text();
  let payload = null;
  try { payload = text ? JSON.parse(text) : null; } catch { payload = null; }

  if (!res.ok) {
    const err = payload?.error || {};
    if (res.status === 401 && !path.startsWith('/auth/')) {
      setToken('');
      document.dispatchEvent(new CustomEvent('auth:expired'));
    }
    throw new ApiError(res.status, err.code || 'ERROR', err.message || `请求失败（${res.status}）`, err.details);
  }
  return payload ? (payload.data !== undefined ? payload : { data: payload }) : { data: null };
}

export const api = {
  get: (path, query) => request(path, { query }),
  post: (path, body) => request(path, { method: 'POST', body }),
  patch: (path, body) => request(path, { method: 'PATCH', body }),
  del: (path) => request(path, { method: 'DELETE' }),

  // ---- 领域方法，集中管理路径，避免视图里散落字符串
  login: (body) => request('/auth/login', { method: 'POST', body }),
  register: (body) => request('/auth/register', { method: 'POST', body }),
  me: () => request('/auth/me'),
  communities: () => request('/communities'),
  items: (query) => request('/items', { query }),
  item: (id) => request(`/items/${id}`),
  myItems: () => request('/items/mine'),
  favorites: () => request('/items/mine/favorites'),
  createItem: (body) => request('/items', { method: 'POST', body }),
  updateItem: (id, body) => request(`/items/${id}`, { method: 'PATCH', body }),
  deleteItem: (id) => request(`/items/${id}`, { method: 'DELETE' }),
  favorite: (id) => request(`/items/${id}/favorite`, { method: 'POST' }),
  reportItem: (id, body) => request(`/items/${id}/report`, { method: 'POST', body }),
  matches: (id) => request(`/ai/matches/${id}`),
  chains: (id) => request(`/ai/chains/${id}`),
  recommendations: () => request('/ai/recommendations'),
  nlSearch: (q) => request('/ai/search', { query: { q } }),
  suggestTags: (query) => request('/ai/tags', { query }),
  exchanges: (query) => request('/exchanges', { query }),
  exchange: (id) => request(`/exchanges/${id}`),
  createExchange: (body) => request('/exchanges', { method: 'POST', body }),
  exchangeAction: (id, action, body) => request(`/exchanges/${id}/${action}`, { method: 'POST', body }),
  createChain: (body) => request('/chains', { method: 'POST', body }),
  myChains: () => request('/chains'),
  chain: (id) => request(`/chains/${id}`),
  chainAction: (id, action) => request(`/chains/${id}/${action}`, { method: 'POST' }),
  conversations: () => request('/conversations'),
  messages: (id, query) => request(`/conversations/${id}/messages`, { query }),
  sendMessage: (body) => request('/messages', { method: 'POST', body }),
  profile: (id) => request(`/users/${id}`),
  updateProfile: (body) => request('/users/me/profile', { method: 'PATCH', body }),
  credit: () => request('/users/me/credit'),
  notifications: () => request('/users/me/notifications'),
  readNotifications: (id) => request('/users/me/notifications/read', { method: 'POST', body: { id } }),
  adminStats: () => request('/admin/stats'),
  adminUsers: () => request('/admin/users'),
  adminItems: (status) => request('/admin/items', { query: { status } }),
  adminAudit: (id, body) => request(`/admin/items/${id}`, { method: 'PATCH', body }),
  adminReports: (status) => request('/admin/reports', { query: { status } }),
  adminHandleReport: (id, body) => request(`/admin/reports/${id}`, { method: 'PATCH', body }),
};
