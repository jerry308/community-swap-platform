import path from 'node:path';
import express from 'express';
import { config } from './config.js';
import apiRoutes from './routes/index.js';
import { attachUser } from './middleware/auth.js';
import { errorHandler, notFoundHandler, requestLogger } from './middleware/error.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '8mb' }));
  app.use(requestLogger);
  app.use('/api', attachUser);

  app.get('/api/health', (req, res) => {
    res.json({ data: { status: 'ok', service: 'community-swap', time: new Date().toISOString() } });
  });

  app.use('/api', apiRoutes);
  app.use('/api', notFoundHandler);

  // 前端静态资源
  // 关闭强缓存：修改前端文件后刷新即生效（用 ETag 协商缓存）
  app.use(express.static(config.webDir, { extensions: ['html'], maxAge: 0, etag: true }));

  // 单页应用回退：非 /api 的 GET 一律返回 index.html
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    return res.sendFile(path.join(config.webDir, 'index.html'));
  });

  app.use(errorHandler);
  return app;
}

