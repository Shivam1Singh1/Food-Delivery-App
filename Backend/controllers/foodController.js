import mongoose from 'mongoose';
import foodModel from '../models/foodModel.js';
import { FOOD_CATEGORIES } from '../config/constants.js';
import { removeImage } from '../utils/images.js';
import { asyncHandler, ApiError } from '../utils/asyncHandler.js';

/**
 * Multipart form fields always arrive as strings, so Boolean(value) would read
 * the string "false" as true. Anything that is not clearly a boolean is a 400
 * rather than a silent coercion.
 */
const parseBoolean = (value, field) => {
    if (typeof value === 'boolean') return value;
    if (value === 'true' || value === '1' || value === 1) return true;
    if (value === 'false' || value === '0' || value === 0) return false;
    throw new ApiError(400, `${field} must be true or false`);
};

/*
 * None of the handlers below clean up req.file on failure: the error handler
 * deletes it for every failure path, including ones no handler can see.
 */
export const addFood = asyncHandler(async (req, res) => {
    if (!req.file) throw new ApiError(400, 'A product image is required');

    const { name, description, price, category } = req.body;
    const numericPrice = Number(price);

    if (!name?.trim() || !description?.trim() || !category) {
        throw new ApiError(400, 'Name, description, price and category are all required');
    }
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
        throw new ApiError(400, 'Price must be a positive number');
    }
    if (!FOOD_CATEGORIES.includes(category)) {
        throw new ApiError(400, `Category must be one of: ${FOOD_CATEGORIES.join(', ')}`);
    }

    const food = await foodModel.create({
        name: name.trim(),
        description: description.trim(),
        price: numericPrice,
        category,
        image: req.file.filename,
    });

    res.status(201).json({ success: true, message: 'Food added', data: food });
});

export const listFood = asyncHandler(async (req, res) => {
    const { category, search } = req.query;

    const filter = {};
    if (category && category !== 'All') filter.category = category;
    if (search?.trim()) {
        // Escaped so a regex metacharacter typed by the user is matched literally.
        const safe = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        filter.$or = [
            { name: { $regex: safe, $options: 'i' } },
            { description: { $regex: safe, $options: 'i' } },
        ];
    }

    const foods = await foodModel.find(filter).sort({ createdAt: -1 });
    res.json({ success: true, data: foods });
});

export const updateFood = asyncHandler(async (req, res) => {
    const { id, name, description, price, category, isAvailable } = req.body;

    if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid food id');

    const food = await foodModel.findById(id);
    if (!food) throw new ApiError(404, 'Food not found');

    if (name !== undefined) {
        const trimmed = String(name).trim();
        if (!trimmed) throw new ApiError(400, 'Name cannot be empty');
        food.name = trimmed;
    }
    if (description !== undefined) {
        const trimmed = String(description).trim();
        if (!trimmed) throw new ApiError(400, 'Description cannot be empty');
        food.description = trimmed;
    }
    if (price !== undefined) {
        const numericPrice = Number(price);
        if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
            throw new ApiError(400, 'Price must be a positive number');
        }
        food.price = numericPrice;
    }
    if (category !== undefined) {
        if (!FOOD_CATEGORIES.includes(category)) {
            throw new ApiError(400, `Category must be one of: ${FOOD_CATEGORIES.join(', ')}`);
        }
        food.category = category;
    }
    if (isAvailable !== undefined) {
        food.isAvailable = parseBoolean(isAvailable, 'isAvailable');
    }

    /*
     * The image is swapped last and the old file is deleted only once the new
     * filename is committed to the document. A validation failure above throws
     * before this point, so the old image is still referenced by a saved
     * document and survives.
     */
    const previousImage = food.image;
    if (req.file) food.image = req.file.filename;

    await food.save();

    if (req.file && previousImage && previousImage !== req.file.filename) {
        await removeImage(previousImage);
    }

    res.json({ success: true, message: 'Food updated', data: food });
});

export const removeFood = asyncHandler(async (req, res) => {
    const { id } = req.body;

    if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid food id');

    const food = await foodModel.findByIdAndDelete(id);
    if (!food) throw new ApiError(404, 'Food not found');

    await removeImage(food.image);
    res.json({ success: true, message: 'Food removed successfully' });
});

/** One rating per user per dish; re-rating replaces the previous value. */
export const rateFood = asyncHandler(async (req, res) => {
    const { id, value } = req.body;
    const rating = Number(value);

    if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid food id');
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        throw new ApiError(400, 'Rating must be a whole number from 1 to 5');
    }

    const food = await foodModel.findById(id).select('+ratings');
    if (!food) throw new ApiError(404, 'Food not found');

    const existing = food.ratings.find((entry) => entry.userId.equals(req.user.id));
    if (existing) {
        existing.value = rating;
    } else {
        food.ratings.push({ userId: req.user.id, value: rating });
    }

    food.recalculateRating();
    await food.save();

    res.json({
        success: true,
        message: 'Thanks for rating',
        data: { ratingAverage: food.ratingAverage, ratingCount: food.ratingCount },
    });
});
