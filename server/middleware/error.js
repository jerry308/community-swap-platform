import { ApiError } from '../lib/http.js';
import { config } from '../config.js';

export function requestLogger(req, res, next) {
  const started = Date.now();
  res.on('finish', () => {
    if (config.isTest) return;
    const ms = Date.now() - started;
    console.log(`${req.method} ${req.originalUrl} -> ${res.statusCode} ${ms}ms`);
  });
  next();
}

export function notFoundHandler(req, res) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `接口不存在：${req.method} ${req.path}` } });
}

/** 统一错误出口：业务异常直接映射，SQLite 约束冲突转 409，其余 500 并隐藏细节 */
export function errorHandler(err, req, res, _next) {
  if (err instanceof ApiError) {
    return res.status(err.status).json({
      error: { code: err.code, message: err.message, details: err.details },
    });
  }
  if (err?.name === 'SyntaxError' && err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'BAD_JSON', message: '请求体不是合法的 JSON' } });
  }
  if (typeof err?.code === 'string' && err.code.startsWith('SQLITE_CONSTRAINT')) {
    return res.status(409).json({ error: { code: 'CONFLICT', message: '数据冲突：记录已存在或被引用' } });
  }
  console.error('[UNHANDLED]', err);
  return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: '服务器内部错误，请稍后再试' } });
}
