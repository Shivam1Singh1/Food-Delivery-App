import express from 'express';
import {
    validatePromo,
    listPromos,
    addPromo,
    togglePromo,
    removePromo,
} from '../controllers/promoController.js';
import authMiddleware, { adminMiddleware } from '../middleware/auth.js';

const promoRouter = express.Router();

promoRouter.post('/validate', validatePromo);

promoRouter.get('/list', authMiddleware, adminMiddleware, listPromos);
promoRouter.post('/add', authMiddleware, adminMiddleware, addPromo);
promoRouter.post('/toggle', authMiddleware, adminMiddleware, togglePromo);
promoRouter.post('/remove', authMiddleware, adminMiddleware, removePromo);

export default promoRouter;
