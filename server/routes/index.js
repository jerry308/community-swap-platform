import { Router } from 'express';
import authRoutes from './auth.js';
import itemRoutes from './items.js';
import exchangeRoutes from './exchanges.js';
import chainRoutes from './chains.js';
import aiRoutes from './ai.js';
import userRoutes from './users.js';
import communityRoutes from './communities.js';
import messageRoutes from './messages.js';
import adminRoutes from './admin.js';

const router = Router();

router.use('/auth', authRoutes);
router.use('/items', itemRoutes);
router.use('/exchanges', exchangeRoutes);
router.use('/chains', chainRoutes);
router.use('/ai', aiRoutes);
router.use('/users', userRoutes);
router.use('/communities', communityRoutes);
router.use('/', messageRoutes);
router.use('/admin', adminRoutes);

export default router;
