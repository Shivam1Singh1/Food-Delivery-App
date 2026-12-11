import mongoose from 'mongoose';

const promoSchema = new mongoose.Schema(
    {
        code: {
            type: String,
            required: true,
            unique: true,
            uppercase: true,
            trim: true,
        },
        type: { type: String, enum: ['percent', 'flat'], required: true },
        /** Percentage (1-100) when type is "percent", rupees when type is "flat". */
        value: { type: Number, required: true, min: 1 },
        minOrder: { type: Number, default: 0 },
        /** Caps a percentage discount. 0 means uncapped. */
        maxDiscount: { type: Number, default: 0 },
        active: { type: Boolean, default: true },
        expiresAt: { type: Date, default: null },
        usageLimit: { type: Number, default: 0 },
        usedCount: { type: Number, default: 0 },
    },
    { timestamps: true }
);

/**
 * @returns {{ok: true, discount: number} | {ok: false, message: string}}
 */
promoSchema.methods.evaluate = function evaluate(subtotal) {
    if (!this.active) return { ok: false, message: 'This promo code is no longer active' };
    if (this.expiresAt && this.expiresAt.getTime() < Date.now()) {
        return { ok: false, message: 'This promo code has expired' };
    }
    if (this.usageLimit > 0 && this.usedCount >= this.usageLimit) {
        return { ok: false, message: 'This promo code has reached its usage limit' };
    }
    if (subtotal < this.minOrder) {
        return { ok: false, message: `Valid on orders above Rs.${this.minOrder}` };
    }

    let discount =
        this.type === 'percent' ? (subtotal * this.value) / 100 : this.value;

    if (this.type === 'percent' && this.maxDiscount > 0) {
        discount = Math.min(discount, this.maxDiscount);
    }

    // Never discount below zero, and never more than the cart is worth.
    discount = Math.min(Math.round(discount), subtotal);

    return { ok: true, discount };
};

const promoModel = mongoose.models.promo || mongoose.model('promo', promoSchema);

export default promoModel;
