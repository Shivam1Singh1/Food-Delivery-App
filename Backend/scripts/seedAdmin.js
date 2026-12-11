/**
 * Creates (or promotes) the first admin account from ADMIN_* env vars.
 * Run with: npm run seed:admin
 */
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { config } from '../config/env.js';
import { connectDB } from '../config/db.js';
import userModel from '../models/userModel.js';

const { name, email, password } = config.admin;

if (!email || !password) {
    console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD in .env first.');
    process.exit(1);
}
if (password.length < 8) {
    console.error('ADMIN_PASSWORD must be at least 8 characters.');
    process.exit(1);
}

await connectDB();

const existing = await userModel.findOne({ email: email.toLowerCase() });

if (existing) {
    existing.role = 'admin';
    existing.password = await bcrypt.hash(password, 10);
    await existing.save();
    console.log(`Promoted ${existing.email} to admin and reset the password.`);
} else {
    await userModel.create({
        name,
        email: email.toLowerCase(),
        password: await bcrypt.hash(password, 10),
        role: 'admin',
    });
    console.log(`Created admin account ${email.toLowerCase()}.`);
}

await mongoose.disconnect();
