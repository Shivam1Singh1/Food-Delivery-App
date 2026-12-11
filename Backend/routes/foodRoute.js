import express from 'express';
import {
    addFood,
    listFood,
    removeFood,
    updateFood,
    rateFood,
} from '../controllers/foodController.js';
import authMiddleware, { adminMiddleware } from '../middleware/auth.js';
import { uploadImage } from '../middleware/upload.js';

const foodRouter = express.Router();

// Public
foodRouter.get('/list', listFood);

// Signed-in customers
foodRouter.post('/rate', authMiddleware, rateFood);

/*
 * Admin only. These used to be unauthenticated, which let anyone wipe the menu.
 *
 * uploadImage runs *after* the auth and admin checks on purpose: multer writes
 * the file to disk as it parses, so letting it run first would leave an
 * attacker-supplied file behind on every rejected request.
 */
foodRouter.post('/add', authMiddleware, adminMiddleware, uploadImage, addFood);
foodRouter.post('/update', authMiddleware, adminMiddleware, uploadImage, updateFood);
foodRouter.post('/remove', authMiddleware, adminMiddleware, removeFood);

export default foodRouter;
