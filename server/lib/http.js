/** 统一业务异常：status + 机器可读 code + 人类可读 message */
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  static badRequest(message = '请求参数有误', details) {
    return new ApiError(400, 'BAD_REQUEST', message, details);
  }

  static unauthorized(message = '请先登录') {
    return new ApiError(401, 'UNAUTHORIZED', message);
  }

  static forbidden(message = '没有操作权限') {
    return new ApiError(403, 'FORBIDDEN', message);
  }

  static notFound(message = '资源不存在') {
    return new ApiError(404, 'NOT_FOUND', message);
  }

  static conflict(message = '操作冲突，请稍后重试') {
    return new ApiError(409, 'CONFLICT', message);
  }
}

/** 包装 async 路由处理器，把 rejection 交给 Express 错误中间件 */
export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

export function ok(res, data, meta) {
  return res.json(meta ? { data, meta } : { data });
}

export function created(res, data) {
  return res.status(201).json({ data });
}

/** 分页参数解析：page 从 1 开始，pageSize 上限 50 */
export function paging(query, defaultSize = 12) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const rawSize = Number.parseInt(query.pageSize, 10) || defaultSize;
  const pageSize = Math.min(50, Math.max(1, rawSize));
  return { page, pageSize, offset: (page - 1) * pageSize };
}
