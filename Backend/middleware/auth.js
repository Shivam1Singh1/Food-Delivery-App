import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { ApiError } from '../utils/asyncHandler.js';

/**
 * Accepts `Authorization: Bearer <token>` and, for backwards compatibility with
 * older clients, a bare `token` header.
 */
const readToken = (req) => {
    const header = req.headers.authorization;
    if (header?.startsWith('Bearer ')) return header.slice(7).trim();
    if (typeof req.headers.token === 'string') return req.headers.token.trim();
    return null;
};

export const authMiddleware = (req, res, next) => {
    const token = readToken(req);
    if (!token) {
        return next(new ApiError(401, 'Not authorized, please log in again'));
    }

    try {
        const payload = jwt.verify(token, config.jwtSecret);
        req.user = { id: payload.id, role: payload.role ?? 'user' };
        return next();
    } catch {
        // Covers both a tampered signature and an expired token.
        return next(new ApiError(401, 'Session expired, please log in again'));
    }
};

/** Must run after authMiddleware. */
export const adminMiddleware = (req, res, next) => {
    if (req.user?.role !== 'admin') {
        return next(new ApiError(403, 'Admin access required'));
    }
    return next();
};

export default authMiddleware;
