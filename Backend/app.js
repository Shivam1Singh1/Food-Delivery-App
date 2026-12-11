import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';

import { config, isProd } from './config/env.js';
import { ORDER_STATUSES, FOOD_CATEGORIES, STATUS_TRANSITIONS } from './config/constants.js';

import foodRouter from './routes/foodRoute.js';
import userRouter from './routes/userRoute.js';
import cartRouter from './routes/cartRoute.js';
import orderRouter from './routes/orderRoute.js';
import promoRouter from './routes/promoRoute.js';

import { stripeWebhook } from './controllers/orderController.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { ApiError } from './utils/asyncHandler.js';
import { UPLOAD_DIR } from './config/paths.js';

/**
 * Builds the Express app. Kept separate from server.js so it can be imported
 * and exercised without opening a port or a database connection.
 */
export const createApp = () => {
    const app = express();

    app.set('trust proxy', 1);

    // crossOriginResourcePolicy is relaxed so a storefront on another origin can
    // still load the /images served from here.
    app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
    app.use(compression());
    if (process.env.NODE_ENV !== 'test') {
        app.use(morgan(isProd ? 'combined' : 'dev'));
    }

    app.use(
        cors({
            origin(origin, callback) {
                // Allow callers that send no Origin (curl, health checks, same-origin).
                if (!origin || config.allowedOrigins.includes(origin)) {
                    return callback(null, true);
                }
                // Carries a status so a blocked origin is a 403, not a logged 500.
                return callback(new ApiError(403, `Origin not allowed by CORS: ${origin}`));
            },
            credentials: true,
        })
    );

    // The Stripe webhook must see the unparsed body to verify its signature,
    // so it is mounted ahead of the JSON parser.
    app.post('/api/order/webhook', express.raw({ type: 'application/json' }), stripeWebhook);

    app.use(express.json({ limit: '1mb' }));
    app.use('/api', apiLimiter);

    app.use('/images', express.static(UPLOAD_DIR, { maxAge: isProd ? '7d' : 0 }));

    app.use('/api/food', foodRouter);
    app.use('/api/user', userRouter);
    app.use('/api/cart', cartRouter);
    app.use('/api/order', orderRouter);
    app.use('/api/promo', promoRouter);

    app.get('/api/health', (req, res) => {
        res.json({ success: true, status: 'ok', uptime: process.uptime() });
    });

    /** Lets both clients read pricing and enums instead of hardcoding them. */
    app.get('/api/config', (req, res) => {
        res.json({
            success: true,
            data: {
                deliveryFee: config.deliveryFee,
                currency: config.currency,
                orderStatuses: ORDER_STATUSES,
                categories: FOOD_CATEGORIES,
                // Lets admin offer exactly the moves updateStatus will accept.
                statusTransitions: STATUS_TRANSITIONS,
            },
        });
    });

    app.get('/', (req, res) => res.send('API Working'));

    app.use(notFound);
    app.use(errorHandler);

    return app;
};

export default createApp;
