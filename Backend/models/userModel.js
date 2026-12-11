import mongoose from 'mongoose';
import { ADDRESS_FIELDS } from '../utils/address.js';

/**
 * Saved delivery addresses, kept as subdocuments on the user.
 *
 * Nesting them here is what makes ownership structural: an address id that
 * belongs to someone else is simply not in this array, so a lookup misses
 * rather than relying on a filter being remembered. Each address keeps its own
 * _id so the client can address one.
 */
const savedAddressSchema = new mongoose.Schema(
    {
        ...Object.fromEntries(
            ADDRESS_FIELDS.map((field) => [field, { type: String, required: true, trim: true }])
        ),
        label: { type: String, trim: true, default: '' },
        isDefault: { type: Boolean, default: false },
    },
    { timestamps: true }
);

const userSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true },
        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true,
        },
        password: { type: String, required: true, select: false },
        role: { type: String, enum: ['user', 'admin'], default: 'user' },
        cartData: { type: Object, default: {} },
        addresses: { type: [savedAddressSchema], default: [] },

        /*
         * Bumped on a password reset, and carried inside every JWT. A token
         * whose version no longer matches is refused, which is how old logins
         * stop working the moment a password changes.
         *
         * Defaulting to 0 is deliberate: a token issued before this existed
         * carries no version, reads as 0, and matches a user who has never
         * reset -- so nobody is signed out until they actually reset.
         */
        tokenVersion: { type: Number, default: 0 },

        /*
         * Only the hash of the reset token is stored. The token itself exists
         * in one place only: the link in the email.
         */
        passwordResetTokenHash: { type: String, default: null, select: false },
        passwordResetExpiresAt: { type: Date, default: null, select: false },
        passwordChangedAt: { type: Date, default: null },
    },
    { minimize: false, timestamps: true }
);

const userModel = mongoose.models.user || mongoose.model('user', userSchema);

export default userModel;
