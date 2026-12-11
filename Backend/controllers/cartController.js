import mongoose from 'mongoose';
import userModel from '../models/userModel.js';
import foodModel from '../models/foodModel.js';
import { MAX_PER_ITEM } from '../config/constants.js';
import { asyncHandler, ApiError } from '../utils/asyncHandler.js';

const loadUser = async (userId) => {
    const user = await userModel.findById(userId);
    if (!user) throw new ApiError(404, 'User not found');
    return user;
};

export const addToCart = asyncHandler(async (req, res) => {
    const { itemId } = req.body;

    if (!mongoose.isValidObjectId(itemId)) throw new ApiError(400, 'Invalid item id');

    /*
     * Fetched as a document rather than with exists(), so the schema default
     * applies: a dish saved before isAvailable existed reads as available.
     * Only an explicit false blocks the add.
     */
    const food = await foodModel.findById(itemId).select('name isAvailable');
    if (!food) throw new ApiError(404, 'That item is no longer on the menu');
    if (food.isAvailable === false) {
        throw new ApiError(409, `${food.name} is out of stock`);
    }

    const user = await loadUser(req.user.id);
    const cartData = { ...user.cartData };
    const next = (cartData[itemId] ?? 0) + 1;

    if (next > MAX_PER_ITEM) {
        throw new ApiError(400, `You can order at most ${MAX_PER_ITEM} of one item`);
    }

    cartData[itemId] = next;
    user.cartData = cartData;
    await user.save();

    res.json({ success: true, message: 'Added to cart', cartData });
});

export const removeFromCart = asyncHandler(async (req, res) => {
    const { itemId } = req.body;

    if (!mongoose.isValidObjectId(itemId)) throw new ApiError(400, 'Invalid item id');

    const user = await loadUser(req.user.id);
    const cartData = { ...user.cartData };

    if (cartData[itemId] > 1) {
        cartData[itemId] -= 1;
    } else {
        // Drop the key entirely rather than leaving a zero behind.
        delete cartData[itemId];
    }

    user.cartData = cartData;
    await user.save();

    res.json({ success: true, message: 'Removed from cart', cartData });
});

export const getCart = asyncHandler(async (req, res) => {
    const user = await loadUser(req.user.id);
    res.json({ success: true, cartData: user.cartData ?? {} });
});

/**
 * Merges a guest cart held in localStorage into the account cart after login.
 *
 * A single bad entry never stops the rest: each one is either merged or
 * skipped, and the skipped ones are reported so the client can say what
 * happened instead of silently losing them.
 */
export const mergeCart = asyncHandler(async (req, res) => {
    const { cartData: incoming } = req.body;

    if (incoming && typeof incoming !== 'object') {
        throw new ApiError(400, 'cartData must be an object');
    }

    const user = await loadUser(req.user.id);
    const cartData = { ...user.cartData };

    const entries = Object.entries(incoming ?? {});
    const candidateIds = entries
        .map(([itemId]) => itemId)
        .filter((itemId) => mongoose.isValidObjectId(itemId));

    const foods = await foodModel
        .find({ _id: { $in: candidateIds } })
        .select('name isAvailable');
    const foodById = new Map(foods.map((food) => [food._id.toString(), food]));

    const skipped = [];
    let merged = 0;

    for (const [itemId, quantity] of entries) {
        const count = Number(quantity);

        if (!mongoose.isValidObjectId(itemId) || !Number.isInteger(count) || count < 1) {
            skipped.push({ itemId, reason: 'invalid' });
            continue;
        }

        const food = foodById.get(itemId);
        if (!food) {
            // Deleted while the cart sat in localStorage: nothing to name.
            skipped.push({ itemId, reason: 'removed' });
            continue;
        }
        if (food.isAvailable === false) {
            skipped.push({ itemId, name: food.name, reason: 'unavailable' });
            continue;
        }

        cartData[itemId] = Math.min((cartData[itemId] ?? 0) + count, MAX_PER_ITEM);
        merged += 1;
    }

    user.cartData = cartData;
    await user.save();

    res.json({ success: true, cartData, merged, skipped });
});

export const clearCart = asyncHandler(async (req, res) => {
    const user = await loadUser(req.user.id);
    user.cartData = {};
    await user.save();
    res.json({ success: true, cartData: {} });
});
