import { ApiError } from '../lib/http.js';
import { bearerToken, verifyToken } from '../lib/auth.js';
import { getDb } from '../db/index.js';

/** 解析 Bearer Token，挂载 req.user（可为 null），不做拦截 */
export function attachUser(req, _res, next) {
  req.user = null;
  const token = bearerToken(req);
  if (token) {
    const claims = verifyToken(token);
    if (claims && claims.sub) {
      const row = getDb().prepare('SELECT * FROM users WHERE id = ?').get(Number(claims.sub));
      if (row && row.status === 'active') req.user = { ...row };
    }
  }
  next();
}

export function requireAuth(req, _res, next) {
  if (!req.user) return next(ApiError.unauthorized('请先登录后再操作'));
  return next();
}

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized('请先登录后再操作'));
    if (!roles.includes(req.user.role)) return next(ApiError.forbidden('该操作需要更高权限'));
    return next();
  };
}
