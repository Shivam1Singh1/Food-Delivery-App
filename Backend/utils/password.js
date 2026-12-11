import bcrypt from 'bcryptjs';
import { ApiError } from './asyncHandler.js';

/**
 * One definition of what a password must be and how it is stored, used by
 * registration and by a password reset. Keeping them in the same place is what
 * stops a reset from quietly accepting something the sign-up form would not.
 */
export const MIN_PASSWORD_LENGTH = 8;

const BCRYPT_ROUNDS = 10;

export const assertPasswordAllowed = (password) => {
    if (typeof password !== 'string' || !password) {
        throw new ApiError(400, 'A password is required');
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
        throw new ApiError(400, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
    }
};

export const hashPassword = (password) => bcrypt.hash(password, BCRYPT_ROUNDS);

/** Validates, then hashes. The only way a password should reach the database. */
export const preparePassword = async (password) => {
    assertPasswordAllowed(password);
    return hashPassword(password);
};
