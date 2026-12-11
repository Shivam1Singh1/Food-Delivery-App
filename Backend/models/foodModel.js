import mongoose from 'mongoose';
import { FOOD_CATEGORIES } from '../config/constants.js';

const ratingSchema = new mongoose.Schema(
    {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true },
        value: { type: Number, required: true, min: 1, max: 5 },
    },
    { _id: false }
);

const foodSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true },
        description: { type: String, required: true, trim: true },
        price: { type: Number, required: true, min: 0 },
        image: { type: String, required: true },
        category: { type: String, required: true, enum: FOOD_CATEGORIES },
        isAvailable: { type: Boolean, default: true },

        // Denormalised aggregates so the menu list never has to compute them.
        ratingAverage: { type: Number, default: 0, min: 0, max: 5 },
        ratingCount: { type: Number, default: 0 },
        ratings: { type: [ratingSchema], default: [], select: false },
    },
    { timestamps: true }
);

foodSchema.index({ name: 'text', description: 'text' });

/** Recomputes the cached average from the embedded ratings. */
foodSchema.methods.recalculateRating = function recalculateRating() {
    const total = this.ratings.reduce((sum, entry) => sum + entry.value, 0);
    this.ratingCount = this.ratings.length;
    this.ratingAverage = this.ratingCount
        ? Math.round((total / this.ratingCount) * 10) / 10
        : 0;
};

const foodModel = mongoose.models.food || mongoose.model('food', foodSchema);

export default foodModel;
