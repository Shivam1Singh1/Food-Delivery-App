import mongoose from 'mongoose';
import promoModel from '../models/promoModel.js';
import { asyncHandler, ApiError } from '../utils/asyncHandler.js';

/** Public: checks a code against a subtotal and returns the discount it earns. */
export const validatePromo = asyncHandler(async (req, res) => {
    const { code, subtotal } = req.body;
    const amount = Number(subtotal);

    if (!code?.trim()) throw new ApiError(400, 'Enter a promo code');
    if (!Number.isFinite(amount) || amount < 0) throw new ApiError(400, 'Invalid cart subtotal');

    const promo = await promoModel.findOne({ code: code.toUpperCase().trim() });
    if (!promo) throw new ApiError(404, 'That promo code is not valid');

    const result = promo.evaluate(amount);
    if (!result.ok) throw new ApiError(400, result.message);

    res.json({
        success: true,
        message: `Promo ${promo.code} applied`,
        data: {
            code: promo.code,
            type: promo.type,
            value: promo.value,
            discount: result.discount,
        },
    });
});

export const listPromos = asyncHandler(async (req, res) => {
    const promos = await promoModel.find({}).sort({ createdAt: -1 });
    res.json({ success: true, data: promos });
});

export const addPromo = asyncHandler(async (req, res) => {
    const { code, type, value, minOrder, maxDiscount, expiresAt, usageLimit } = req.body;

    if (!code?.trim()) throw new ApiError(400, 'A code is required');
    if (!['percent', 'flat'].includes(type)) {
        throw new ApiError(400, 'Type must be either "percent" or "flat"');
    }

    const numericValue = Number(value);
    if (!Number.isFinite(numericValue) || numericValue < 1) {
        throw new ApiError(400, 'Value must be a positive number');
    }
    if (type === 'percent' && numericValue > 100) {
        throw new ApiError(400, 'A percentage discount cannot exceed 100');
    }

    const normalised = code.toUpperCase().trim();
    if (await promoModel.exists({ code: normalised })) {
        throw new ApiError(409, 'That promo code already exists');
    }

    const promo = await promoModel.create({
        code: normalised,
        type,
        value: numericValue,
        minOrder: Number(minOrder) || 0,
        maxDiscount: Number(maxDiscount) || 0,
        usageLimit: Number(usageLimit) || 0,
        expiresAt: expiresAt ? new Date(expiresAt) : null,
    });

    res.status(201).json({ success: true, message: 'Promo code created', data: promo });
});

export const togglePromo = asyncHandler(async (req, res) => {
    const { id } = req.body;
    if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid promo id');

    const promo = await promoModel.findById(id);
    if (!promo) throw new ApiError(404, 'Promo code not found');

    promo.active = !promo.active;
    await promo.save();

    res.json({
        success: true,
        message: promo.active ? 'Promo activated' : 'Promo deactivated',
        data: promo,
    });
});

export const removePromo = asyncHandler(async (req, res) => {
    const { id } = req.body;
    if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid promo id');

    const promo = await promoModel.findByIdAndDelete(id);
    if (!promo) throw new ApiError(404, 'Promo code not found');

    res.json({ success: true, message: 'Promo code removed' });
});
