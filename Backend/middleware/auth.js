import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import userModel from '../models/userModel.js';
import { asyncHandler, ApiError } from '../utils/asyncHandler.js';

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

/**
 * Verifies the token, then checks it against the account it claims.
 *
 * The lookup is what lets a password reset invalidate tokens already issued:
 * the version inside the token has to match the one on the user. It costs one
 * primary-key read per authenticated request, selecting two fields, and it
 * also means a token for a deleted account stops working.
 *
 * A token minted before versions existed carries none and reads as 0, which
 * matches a user who has never reset -- so no one is signed out by the upgrade
 * itself, only by resetting their password.
 */
export const authMiddleware = asyncHandler(async (req, res, next) => {
    const token = readToken(req);
    if (!token) {
        return next(new ApiError(401, 'Not authorized, please log in again'));
    }

    let payload;
    try {
        payload = jwt.verify(token, config.jwtSecret);
    } catch {
        // Covers both a tampered signature and an expired token.
        return next(new ApiError(401, 'Session expired, please log in again'));
    }

    const user = await userModel.findById(payload.id).select('tokenVersion role');
    if (!user) {
        return next(new ApiError(401, 'Session expired, please log in again'));
    }

    if ((payload.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) {
        return next(
            new ApiError(401, 'Your password was changed, please log in again')
        );
    }

    // The role is read from the account, not the token, so a change takes
    // effect without waiting for the token to expire.
    req.user = { id: payload.id, role: user.role ?? 'user' };
    return next();
});

/** Must run after authMiddleware. */
export const adminMiddleware = (req, res, next) => {
    if (req.user?.role !== 'admin') {
        return next(new ApiError(403, 'Admin access required'));
    }
    return next();
};

export default authMiddleware;
