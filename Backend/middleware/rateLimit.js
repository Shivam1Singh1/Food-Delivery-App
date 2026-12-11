import rateLimit from 'express-rate-limit';

/*
 * Limits are configurable so a deployment can tighten or loosen them without a
 * code change -- and so a test run can raise them out of the way, or lower one
 * to prove it actually trips. The defaults are the production values.
 */
const limitFrom = (key, fallback) => {
    const value = Number(process.env[key]);
    return Number.isFinite(value) && value > 0 ? value : fallback;
};

/** Blunt brute-force protection on the credential endpoints. */
export const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: limitFrom('RATE_LIMIT_AUTH_MAX', 20),
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { success: false, message: 'Too many attempts, please try again later' },
});

/**
 * Tighter than authLimiter. Both reset routes handle a credential, so they are
 * worth throttling harder than a plain login attempt -- it also keeps the
 * forgot-password route from being used to post mail at someone.
 */
export const passwordResetLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: limitFrom('RATE_LIMIT_RESET_MAX', 5),
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
        success: false,
        message: 'Too many password reset attempts, please try again later',
    },
});

export const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: limitFrom('RATE_LIMIT_API_MAX', 300),
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { success: false, message: 'Too many requests, please slow down' },
});
