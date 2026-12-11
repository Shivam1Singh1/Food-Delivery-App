/**
 * Inserts a few starter promo codes. Safe to re-run: existing codes are skipped.
 * Run with: npm run seed:promos
 */
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import promoModel from '../models/promoModel.js';

const PROMOS = [
    { code: 'WELCOME10', type: 'percent', value: 10, minOrder: 300, maxDiscount: 150 },
    { code: 'FLAT100', type: 'flat', value: 100, minOrder: 600 },
    { code: 'FEAST20', type: 'percent', value: 20, minOrder: 1200, maxDiscount: 400 },
];

await connectDB();

for (const promo of PROMOS) {
    const exists = await promoModel.exists({ code: promo.code });
    if (exists) {
        console.log(`Skipped ${promo.code} (already exists)`);
        continue;
    }
    await promoModel.create(promo);
    console.log(`Created ${promo.code}`);
}

await mongoose.disconnect();
