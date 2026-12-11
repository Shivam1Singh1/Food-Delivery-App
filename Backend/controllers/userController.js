import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import validator from 'validator';
import userModel from '../models/userModel.js';
import { config } from '../config/env.js';
import { asyncHandler, ApiError } from '../utils/asyncHandler.js';
import { validateAddress } from '../utils/address.js';

const createToken = (user) =>
    jwt.sign({ id: user._id, role: user.role }, config.jwtSecret, {
        expiresIn: config.jwtExpiresIn,
    });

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
    if (password.length < 8) {
        throw new ApiError(400, 'Password must be at least 8 characters');
    }

    const exists = await userModel.exists({ email: email.toLowerCase() });
    if (exists) {
        throw new ApiError(409, 'An account with that email already exists');
    }

    const hashedPassword = await bcrypt.hash(password, 10);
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
