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

    /*
     * How long a refund may sit in "pending" before a retry is allowed to
     * claim it again. Long enough that a refund Stripe is genuinely still
     * processing is left alone, short enough that one abandoned by a stopped
     * process does not stay stuck.
     */
    stalePendingRefundMinutes: Number(optional('REFUND_STALE_MINUTES', 5)),

    admin: {
        name: optional('ADMIN_NAME', 'Admin'),
        email: optional('ADMIN_EMAIL', ''),
        password: optional('ADMIN_PASSWORD', ''),
    },

    /*
     * All optional. An empty SMTP_HOST means mail is switched off rather than
     * broken: the app boots and every send becomes a no-op.
     */
    smtp: {
        host: optional('SMTP_HOST', ''),
        port: Number(optional('SMTP_PORT', 587)),
        secure: optional('SMTP_SECURE', 'false') === 'true',
        user: optional('SMTP_USER', ''),
        pass: optional('SMTP_PASS', ''),
    },
    mailFrom: optional('MAIL_FROM', ''),
};

export const isProd = config.env === 'production';
