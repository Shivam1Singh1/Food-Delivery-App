import express from 'express';
import {
    addToCart,
    removeFromCart,
    getCart,
    mergeCart,
    clearCart,
} from '../controllers/cartController.js';
import authMiddleware from '../middleware/auth.js';

const cartRouter = express.Router();

cartRouter.post('/add', authMiddleware, addToCart);
cartRouter.post('/remove', authMiddleware, removeFromCart);
cartRouter.post('/get', authMiddleware, getCart);
cartRouter.post('/merge', authMiddleware, mergeCart);
cartRouter.post('/clear', authMiddleware, clearCart);

export default cartRouter;
