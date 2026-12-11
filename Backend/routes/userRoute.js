import express from 'express';
import {
    loginUser,
    registerUser,
    loginAdmin,
    getProfile,
    listAddresses,
    addAddress,
    updateAddress,
    removeAddress,
    setDefaultAddress,
} from '../controllers/userController.js';
import authMiddleware from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimit.js';

const userRouter = express.Router();

userRouter.post('/register', authLimiter, registerUser);
userRouter.post('/login', authLimiter, loginUser);
userRouter.post('/admin/login', authLimiter, loginAdmin);
userRouter.get('/me', authMiddleware, getProfile);

// Saved addresses. Each handler is scoped to the caller's own document.
userRouter.get('/addresses', authMiddleware, listAddresses);
userRouter.post('/addresses/add', authMiddleware, addAddress);
userRouter.post('/addresses/update', authMiddleware, updateAddress);
userRouter.post('/addresses/remove', authMiddleware, removeAddress);
userRouter.post('/addresses/default', authMiddleware, setDefaultAddress);

export default userRouter;
