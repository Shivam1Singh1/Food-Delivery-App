import crypto from 'node:crypto';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import validator from 'validator';
import userModel from '../models/userModel.js';
import { config } from '../config/env.js';
import { asyncHandler, ApiError } from '../utils/asyncHandler.js';
import { validateAddress } from '../utils/address.js';
import { preparePassword } from '../utils/password.js';
import { sendMail } from '../utils/mailer.js';
import { passwordResetEmail } from '../utils/emailTemplates.js';

const createToken = (user) =>
    jwt.sign(
        // tokenVersion travels with the token so a reset can invalidate it.
        { id: user._id, role: user.role, tokenVersion: user.tokenVersion ?? 0 },
        config.jwtSecret,
        { expiresIn: config.jwtExpiresIn }
    );

/** How long a reset link stays usable. */
const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;

const hashResetToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

const publicUser = (user) => ({
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
});

export const registerUser = asyncHandler(async (req, res) => {
    const { name, email, password } = req.body;

    if (!name?.trim() || !email || !password) {
        throw new ApiError(400, 'Name, email and password are all required');
    }
    if (!validator.isEmail(email)) {
        throw new ApiError(400, 'Please enter a valid email');
    }

    const exists = await userModel.exists({ email: email.toLowerCase() });
    if (exists) {
        throw new ApiError(409, 'An account with that email already exists');
    }

    // Shared with the reset flow, so both enforce the same rules and hashing.
    const hashedPassword = await preparePassword(password);
    const user = await userModel.create({
        name: name.trim(),
        email: email.toLowerCase(),
        password: hashedPassword,
        // Role is never taken from the request body: that would be privilege escalation.
        role: 'user',
    });

    res.status(201).json({ success: true, token: createToken(user), user: publicUser(user) });
});

export const loginUser = asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        throw new ApiError(400, 'Email and password are required');
    }

    const user = await userModel.findOne({ email: email.toLowerCase() }).select('+password');

    // Same message either way so the endpoint can't be used to enumerate accounts.
    if (!user || !(await bcrypt.compare(password, user.password))) {
        throw new ApiError(401, 'Invalid email or password');
    }

    res.json({ success: true, token: createToken(user), user: publicUser(user) });
});

/** Admin panel login: same credentials, but refuses non-admin accounts. */
export const loginAdmin = asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        throw new ApiError(400, 'Email and password are required');
    }

    const user = await userModel.findOne({ email: email.toLowerCase() }).select('+password');

    if (!user || !(await bcrypt.compare(password, user.password))) {
        throw new ApiError(401, 'Invalid email or password');
    }
    if (user.role !== 'admin') {
        throw new ApiError(403, 'This account does not have admin access');
    }

    res.json({ success: true, token: createToken(user), user: publicUser(user) });
});

/** Lets a client confirm a stored token is still valid on boot. */
export const getProfile = asyncHandler(async (req, res) => {
    const user = await userModel.findById(req.user.id);
    if (!user) throw new ApiError(404, 'User not found');
    res.json({ success: true, user: publicUser(user) });
});

/* ------------------------------------------------------------------ *
 * Password reset
 * ------------------------------------------------------------------ */

/**
 * Starts a reset.
 *
 * The response is identical whether or not the address has an account, so this
 * endpoint cannot be used to find out who is registered. The link is built
 * from the configured client URL rather than anything in the request, so a
 * forged Host header cannot point the link at another site.
 */
export const forgotPassword = asyncHandler(async (req, res) => {
    const { email } = req.body;

    const sameAnswer = {
        success: true,
        message: 'If that email has an account, a reset link is on its way.',
    };

    if (!email || !validator.isEmail(email)) {
        // Still the same answer: a malformed address reveals nothing either.
        return res.json(sameAnswer);
    }

    const user = await userModel.findOne({ email: email.toLowerCase() });

    if (user) {
        const token = crypto.randomBytes(32).toString('hex');

        user.passwordResetTokenHash = hashResetToken(token);
        user.passwordResetExpiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);
        await user.save();

        const resetUrl = `${config.frontendUrl}/reset-password?token=${token}`;

        /*
         * Queued, not awaited, so the response time does not depend on SMTP --
         * which would otherwise leak whether an account exists. The link is
         * never logged: it is a credential until it is used.
         */
        setImmediate(async () => {
            try {
                const { subject, html, text } = passwordResetEmail({
                    name: user.name,
                    resetUrl,
                    minutes: RESET_TOKEN_TTL_MS / 60000,
                });
                await sendMail({ to: user.email, subject, html, text, key: 'password-reset' });
            } catch (error) {
                console.error(`Password reset email failed: ${error.message}`);
            }
        });
    }

    res.json(sameAnswer);
});

/**
 * Completes a reset.
 *
 * The token is consumed by one conditional write that also checks the expiry,
 * so it works exactly once: two simultaneous requests cannot both match, and a
 * reused or expired token matches nothing. Bumping tokenVersion in the same
 * write is what stops every login issued before this moment.
 */
export const resetPassword = asyncHandler(async (req, res) => {
    const { token, password } = req.body;

    if (!token || typeof token !== 'string') {
        throw new ApiError(400, 'That reset link is invalid or has expired');
    }

    // Same rules and hashing as registration, and checked before the claim so
    // a weak password does not burn the token.
    const hashedPassword = await preparePassword(password);

    const claimed = await userModel.findOneAndUpdate(
        {
            passwordResetTokenHash: hashResetToken(token),
            passwordResetExpiresAt: { $gt: new Date() },
        },
        {
            $set: {
                password: hashedPassword,
                passwordChangedAt: new Date(),
                passwordResetTokenHash: null,
                passwordResetExpiresAt: null,
            },
            // Invalidates every token already in the wild for this account.
            $inc: { tokenVersion: 1 },
        },
        { returnDocument: 'after' }
    );

    if (!claimed) {
        // Expired, already used, or never valid: all one answer.
        throw new ApiError(400, 'That reset link is invalid or has expired');
    }

    res.json({
        success: true,
        message: 'Your password has been changed. Please log in.',
    });
});

/* ------------------------------------------------------------------ *
 * Saved addresses
 *
 * Every handler loads the caller's own document and works on its
 * addresses array. An id belonging to another account is therefore not
 * found at all -- ownership is a property of where the data lives, not
 * of a filter each handler has to remember to apply.
 * ------------------------------------------------------------------ */

const loadSelf = async (userId) => {
    const user = await userModel.findById(userId);
    if (!user) throw new ApiError(404, 'User not found');
    return user;
};

const requireOwnAddress = (user, addressId) => {
    if (!mongoose.isValidObjectId(addressId)) throw new ApiError(400, 'Invalid address id');
    const address = user.addresses.id(addressId);
    if (!address) throw new ApiError(404, 'Address not found');
    return address;
};

/** Leaves exactly one address flagged as the default. */
const makeOnlyDefault = (user, addressId) => {
    for (const address of user.addresses) {
        address.isDefault = address._id.toString() === addressId.toString();
    }
};

export const listAddresses = asyncHandler(async (req, res) => {
    const user = await loadSelf(req.user.id);
    res.json({ success: true, data: user.addresses });
});

export const addAddress = asyncHandler(async (req, res) => {
    const user = await loadSelf(req.user.id);
    const fields = validateAddress(req.body.address ?? req.body);

    const address = user.addresses.create({
        ...fields,
        label: String(req.body.label ?? '').trim(),
    });
    user.addresses.push(address);

    // The first address saved is the default, and an explicit request wins.
    if (user.addresses.length === 1 || req.body.isDefault === true) {
        makeOnlyDefault(user, address._id);
    }

    await user.save();
    res.status(201).json({ success: true, message: 'Address saved', data: user.addresses });
});

export const updateAddress = asyncHandler(async (req, res) => {
    const user = await loadSelf(req.user.id);
    const address = requireOwnAddress(user, req.body.addressId);

    // Validated whole, so an edit cannot leave a saved address incomplete.
    const fields = validateAddress({ ...address.toObject(), ...(req.body.address ?? req.body) });
    address.set(fields);
    if (req.body.label !== undefined) address.label = String(req.body.label).trim();
    if (req.body.isDefault === true) makeOnlyDefault(user, address._id);

    await user.save();
    res.json({ success: true, message: 'Address updated', data: user.addresses });
});

export const removeAddress = asyncHandler(async (req, res) => {
    const user = await loadSelf(req.user.id);
    const address = requireOwnAddress(user, req.body.addressId);

    const wasDefault = address.isDefault;
    address.deleteOne();

    // Removing the default promotes whichever address is left first.
    if (wasDefault && user.addresses.length) {
        makeOnlyDefault(user, user.addresses[0]._id);
    }

    await user.save();
    res.json({ success: true, message: 'Address removed', data: user.addresses });
});

export const setDefaultAddress = asyncHandler(async (req, res) => {
    const user = await loadSelf(req.user.id);
    const address = requireOwnAddress(user, req.body.addressId);

    makeOnlyDefault(user, address._id);
    await user.save();

    res.json({ success: true, message: 'Default address updated', data: user.addresses });
});
