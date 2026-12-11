import express from 'express';
import {
    placeOrder,
    verifyOrder,
    userOrders,
    listOrders,
    updateStatus,
    orderStats,
    reorder,
} from '../controllers/orderController.js';
import authMiddleware, { adminMiddleware } from '../middleware/auth.js';

const orderRouter = express.Router();

// Customer
orderRouter.post('/place', authMiddleware, placeOrder);
orderRouter.post('/verify', authMiddleware, verifyOrder);
orderRouter.post('/userorders', authMiddleware, userOrders);
// Ownership is checked in the handler: a user can only reorder their own order.
orderRouter.post('/reorder', authMiddleware, reorder);

// Admin only. Previously these were open to anyone on the internet.
orderRouter.get('/list', authMiddleware, adminMiddleware, listOrders);
orderRouter.post('/status', authMiddleware, adminMiddleware, updateStatus);
orderRouter.get('/stats', authMiddleware, adminMiddleware, orderStats);

export default orderRouter;
