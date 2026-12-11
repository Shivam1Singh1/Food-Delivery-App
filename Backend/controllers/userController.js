import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import validator from 'validator';
import userModel from '../models/userModel.js';
import { config } from '../config/env.js';
import { asyncHandler, ApiError } from '../utils/asyncHandler.js';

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
