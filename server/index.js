import { createApp } from './app.js';
import { config } from './config.js';
import { getDb } from './db/index.js';
import { seedIfEmpty } from './db/seed.js';

const app = createApp();

// 首次启动时自动写入演示数据，保证"开箱即用"
try {
  const db = getDb();
  const seeded = seedIfEmpty(db);
  if (seeded) console.log('[seed] 数据库为空，已写入演示数据（账号 taixin / 123456）');
} catch (err) {
  console.error('[seed] 初始化演示数据失败：', err.message);
}

const server = app.listen(config.port, config.host, () => {
  console.log(`\n  邻里换 · 社区闲置物品智能交换平台`);
  console.log(`  API & Web: http://${config.host}:${config.port}`);
  console.log(`  健康检查:  http://${config.host}:${config.port}/api/health\n`);
});

const shutdown = (signal) => {
  console.log(`\n[${signal}] 正在关闭服务...`);
  server.close(() => process.exit(0));
};
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

export { app, server };
