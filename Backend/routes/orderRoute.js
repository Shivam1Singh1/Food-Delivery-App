import express from 'express';
import {
    placeOrder,
    verifyOrder,
    userOrders,
    listOrders,
    updateStatus,
    orderStats,
    reorder,
    cancelOrder,
    retryRefund,
} from '../controllers/orderController.js';
import authMiddleware, { adminMiddleware } from '../middleware/auth.js';

const orderRouter = express.Router();

// Customer
orderRouter.post('/place', authMiddleware, placeOrder);
orderRouter.post('/verify', authMiddleware, verifyOrder);
orderRouter.post('/userorders', authMiddleware, userOrders);
// Ownership is checked in the handler: a user can only reorder their own order.
orderRouter.post('/reorder', authMiddleware, reorder);
// Ownership and the cancellable window are both enforced by the claim inside.
orderRouter.post('/cancel', authMiddleware, cancelOrder);

// Admin only. Previously these were open to anyone on the internet.
orderRouter.get('/list', authMiddleware, adminMiddleware, listOrders);
orderRouter.post('/status', authMiddleware, adminMiddleware, updateStatus);
orderRouter.get('/stats', authMiddleware, adminMiddleware, orderStats);
orderRouter.post('/refund/retry', authMiddleware, adminMiddleware, retryRefund);

export default orderRouter;
