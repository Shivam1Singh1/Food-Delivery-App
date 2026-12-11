import 'dotenv/config';

/**
 * Centralised, validated configuration.
 * Fails fast at boot rather than throwing obscure errors deep in a request.
 */
const required = (key) => {
    const value = process.env[key];
    if (!value) {
        throw new Error(
            `Missing required environment variable: ${key}. Copy .env.example to .env and fill it in.`
        );
    }
    return value;
};

const optional = (key, fallback) => process.env[key] ?? fallback;

export const config = {
    env: optional('NODE_ENV', 'development'),
    port: Number(optional('PORT', 4000)),

    mongoUri: required('MONGODB_URI'),

    jwtSecret: required('JWT_SECRET'),
    jwtExpiresIn: optional('JWT_EXPIRES_IN', '7d'),

    stripeSecretKey: required('STRIPE_SECRET_KEY'),
    stripeWebhookSecret: optional('STRIPE_WEBHOOK_SECRET', ''),

    frontendUrl: optional('FRONTEND_URL', 'http://localhost:5173'),
    allowedOrigins: optional('ALLOWED_ORIGINS', 'http://localhost:5173,http://localhost:5174')
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),

    deliveryFee: Number(optional('DELIVERY_FEE', 120)),
    currency: optional('CURRENCY', 'inr'),

    admin: {
        name: optional('ADMIN_NAME', 'Admin'),
        email: optional('ADMIN_EMAIL', ''),
        password: optional('ADMIN_PASSWORD', ''),
    },
};

export const isProd = config.env === 'production';
