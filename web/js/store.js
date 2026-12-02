/** 极简全局状态 + 事件订阅，避免引入框架 */
import { api, session, setToken } from './api.js';

const listeners = new Set();

export const store = {
  user: null,
  stat: null,
  notifications: { unread: 0, list: [] },
  categories: [],
  communities: [],

  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  emit(event = 'change') {
    for (const fn of listeners) fn(event, this);
  },

  isLoggedIn() {
    return Boolean(this.user);
  },

  isAdmin() {
    return this.user && ['community_admin', 'platform_admin'].includes(this.user.role);
  },

  async bootstrap() {
    const [communities] = await Promise.all([api.communities().catch(() => ({ data: [] }))]);
    this.communities = communities.data || [];
    if (session.token) {
      try {
        const { data } = await api.me();
        this.user = data.user;
        this.stat = data.stat;
        this.notifications.unread = data.stat?.unreadNotifications || 0;
      } catch {
        setToken('');
        this.user = null;
      }
    }
    this.emit('boot');
  },

  async refreshUser() {
    if (!session.token) return null;
    const { data } = await api.me();
    this.user = data.user;
    this.stat = data.stat;
    this.notifications.unread = data.stat?.unreadNotifications || 0;
    this.emit('user');
    return this.user;
  },

  async refreshNotifications() {
    if (!session.token) return;
    const { data } = await api.notifications();
    this.notifications = data;
    this.emit('notifications');
  },

  async login(username, password) {
    const { data } = await api.login({ username, password });
    setToken(data.token);
    this.user = data.user;
    await this.refreshUser().catch(() => {});
    this.emit('login');
    return data.user;
  },

  async register(payload) {
    const { data } = await api.register(payload);
    setToken(data.token);
    this.user = data.user;
    await this.refreshUser().catch(() => {});
    this.emit('login');
    return data.user;
  },

  logout() {
    setToken('');
    this.user = null;
    this.stat = null;
    this.notifications = { unread: 0, list: [] };
    this.emit('logout');
  },
};
