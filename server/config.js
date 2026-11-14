import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');

export const config = {
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '127.0.0.1',
  dbPath: process.env.DB_PATH || path.join(ROOT_DIR, 'server', 'db', 'data', 'community-swap.db'),
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-please-override-in-production',
  jwtTtlSeconds: Number(process.env.JWT_TTL || 60 * 60 * 12),
  webDir: path.join(ROOT_DIR, 'web'),
  isTest: process.env.NODE_ENV === 'test',
};

/** 业务规则常量，集中管理，便于测试与报告引用 */
export const RULES = {
  credit: { init: 60, min: 0, max: 100, tradeOk: 2, reviewGood: 2, reviewBad: -3, violation: -10 },
  levels: [
    { min: 90, name: '金牌邻居', badge: 'gold' },
    { min: 75, name: '银牌邻居', badge: 'silver' },
    { min: 60, name: '普通邻居', badge: 'bronze' },
    { min: 0, name: '观察期邻居', badge: 'grey' },
  ],
  exchange: { autoCancelDays: 7, maxImages: 3, maxImageBytes: 400 * 1024 },
  match: { maxChainLength: 3, maxResults: 20 },
};
