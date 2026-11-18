import { z } from 'zod';
import { ApiError } from './http.js';

export const CATEGORIES = [
  'book', 'digital', 'furniture', 'appliance', 'clothing',
  'toy', 'sports', 'tool', 'kitchen', 'plant', 'other',
];

export const CONDITIONS = ['new', 'like_new', 'good', 'fair'];

/**
 * 用 zod 校验并把错误转换为统一的 400 响应。
 * 这样路由层只需关心业务，不必重复撰写参数判断。
 */
export function parse(schema, payload) {
  const result = schema.safeParse(payload);
  if (!result.success) {
    const details = result.error.issues.map((i) => ({
      path: i.path.join('.'),
      message: i.message,
    }));
    throw new ApiError(400, 'VALIDATION_ERROR', details[0]?.message ? `参数校验失败：${details[0].message}` : '参数校验失败', details);
  }
  return result.data;
}

const id = z.coerce.number().int().positive();
const shortText = (max) => z.string().trim().max(max);

export const schemas = {
  id,

  register: z.object({
    username: z.string().trim().regex(/^[a-zA-Z0-9_]{3,20}$/, '用户名需为 3-20 位字母、数字或下划线'),
    password: z.string().min(6, '密码至少 6 位').max(32, '密码最多 32 位'),
    nickname: z.string().trim().min(1, '昵称不能为空').max(20, '昵称最多 20 字'),
    communityId: id.optional(),
    building: shortText(20).optional().default(''),
    room: shortText(20).optional().default(''),
    inviteCode: shortText(20).optional(),
    phone: z.string().trim().regex(/^$|^1[3-9]\d{9}$/, '手机号格式不正确').optional().default(''),
  }),

  login: z.object({
    username: z.string().trim().min(1, '请输入用户名'),
    password: z.string().min(1, '请输入密码'),
  }),

  updateProfile: z.object({
    nickname: z.string().trim().min(1).max(20).optional(),
    bio: shortText(200).optional(),
    avatar: shortText(2000).optional(),
    phone: z.string().trim().regex(/^$|^1[3-9]\d{9}$/, '手机号格式不正确').optional(),
    building: shortText(20).optional(),
    room: shortText(20).optional(),
  }),

  createItem: z.object({
    title: z.string().trim().min(2, '标题至少 2 个字').max(40, '标题最多 40 字'),
    description: z.string().trim().max(1000, '描述最多 1000 字').optional().default(''),
    category: z.enum(CATEGORIES).optional(),
    conditionLevel: z.enum(CONDITIONS).default('good'),
    tradeMode: z.enum(['swap', 'give']).default('swap'),
    expectedExchange: z.string().trim().max(200, '期望交换最多 200 字').optional().default(''),
    tags: z.array(z.string().trim().min(1).max(12)).max(8).optional().default([]),
    images: z.array(z.string().min(10).max(600_000)).max(3).optional().default([]),
    estValue: z.coerce.number().int().min(0).max(100000).optional().default(0),
  }),

  updateItem: z.object({
    title: z.string().trim().min(2).max(40).optional(),
    description: z.string().trim().max(1000).optional(),
    category: z.enum(CATEGORIES).optional(),
    conditionLevel: z.enum(CONDITIONS).optional(),
    tradeMode: z.enum(['swap', 'give']).optional(),
    expectedExchange: z.string().trim().max(200).optional(),
    tags: z.array(z.string().trim().min(1).max(12)).max(8).optional(),
    images: z.array(z.string().min(10).max(600_000)).max(3).optional(),
    estValue: z.coerce.number().int().min(0).max(100000).optional(),
    status: z.enum(['available', 'offline']).optional(),
  }),

  createExchange: z.object({
    itemId: id,
    offeredItemId: id,
    message: shortText(300).optional().default(''),
    meetPlace: shortText(60).optional().default(''),
    meetTime: shortText(40).optional().default(''),
  }),

  schedule: z.object({
    meetPlace: shortText(60).optional().default(''),
    meetTime: shortText(40).optional().default(''),
  }),

  createChain: z.object({
    itemIds: z.array(id).min(3, '三方交换需 3 件物品').max(3, '当前版本仅支持三方交换'),
    message: shortText(300).optional().default(''),
  }),

  review: z.object({
    rating: z.coerce.number().int().min(1, '评分最低 1 星').max(5, '评分最高 5 星'),
    comment: shortText(300).optional().default(''),
    tags: z.array(z.string().trim().min(1).max(6)).max(5).optional().default([]),
  }),

  createReport: z.object({
    targetType: z.enum(['item', 'user']),
    targetId: id,
    reason: z.enum(['fake', 'prohibited', 'harassment', 'spam', 'other']),
    detail: shortText(300).optional().default(''),
  }),

  handleReport: z.object({
    status: z.enum(['resolved', 'rejected']),
    note: shortText(200).optional().default(''),
  }),

  createCommunity: z.object({
    name: z.string().trim().min(2, '社区名称至少 2 个字').max(30),
    district: shortText(30).optional().default(''),
    address: shortText(60).optional().default(''),
    description: shortText(200).optional().default(''),
    inviteCode: z.string().trim().regex(/^[A-Za-z0-9]{4,12}$/, '邀请码为 4-12 位字母或数字'),
  }),

  sendMessage: z.object({
    conversationId: id.optional(),
    itemId: id.optional(),
    toUserId: id.optional(),
    content: z.string().trim().min(1, '消息不能为空').max(1000),
  }),

  itemQuery: z.object({
    q: shortText(60).optional(),
    category: z.enum(CATEGORIES).optional(),
    communityId: id.optional(),
    status: shortText(20).optional(),
    sort: z.enum(['latest', 'hot', 'match']).optional(),
    ownerId: id.optional(),
    minValue: z.coerce.number().int().min(0).optional(),
    maxValue: z.coerce.number().int().min(0).optional(),
  }),

  auditItem: z.object({
    status: z.enum(['available', 'pending_review', 'offline']),
    note: shortText(100).optional().default(''),
  }),
};
