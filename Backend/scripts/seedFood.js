/**
 * Builds the menu from the photos already sitting in the uploads directory.
 * Run with: npm run seed:food
 *
 * Safe to re-run: a dish whose name already exists is skipped, so nothing is
 * duplicated and no existing image is touched. Photos are matched by the
 * `food_<n>` suffix in their filename, which is how the bundled set is named;
 * a second copy of the same number is ignored rather than becoming a duplicate
 * dish.
 */
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import { UPLOAD_DIR } from '../config/paths.js';
import foodModel from '../models/foodModel.js';

/** food_<n> -> [name, price, category] */
const CATALOGUE = {
    1: ['Greek Salad', 220, 'Salad'],
    2: ['Veg Salad', 180, 'Salad'],
    3: ['Clover Salad', 230, 'Salad'],
    4: ['Chicken Salad', 260, 'Salad'],
    5: ['Lasagna Rolls', 240, 'Rolls'],
    6: ['Peri Peri Rolls', 200, 'Rolls'],
    7: ['Chicken Rolls', 260, 'Rolls'],
    8: ['Veg Rolls', 180, 'Rolls'],
    9: ['Ripple Ice Cream', 140, 'Deserts'],
    10: ['Fruit Ice Cream', 160, 'Deserts'],
    11: ['Jar Ice Cream', 150, 'Deserts'],
    12: ['Vanilla Ice Cream', 120, 'Deserts'],
    13: ['Chicken Sandwich', 250, 'Sandwich'],
    14: ['Vegan Sandwich', 210, 'Sandwich'],
    15: ['Grilled Sandwich', 230, 'Sandwich'],
    16: ['Bread Sandwich', 170, 'Sandwich'],
    17: ['Cup Cake', 130, 'Cake'],
    18: ['Vegan Cake', 290, 'Cake'],
    19: ['Butterscotch Cake', 320, 'Cake'],
    20: ['Sliced Cake', 180, 'Cake'],
    21: ['Garlic Mushroom', 270, 'Pure Veg'],
    22: ['Fried Cauliflower', 240, 'Pure Veg'],
    23: ['Mix Veg Pulao', 260, 'Pure Veg'],
    24: ['Rice Zucchini', 230, 'Pure Veg'],
    25: ['Cheese Pasta', 290, 'Pasta'],
    26: ['Tomato Pasta', 270, 'Pasta'],
    27: ['Creamy Pasta', 300, 'Pasta'],
    28: ['Chicken Pasta', 330, 'Pasta'],
    29: ['Butter Noodles', 210, 'Noodles'],
    30: ['Veg Noodles', 190, 'Noodles'],
    31: ['Somen Noodles', 230, 'Noodles'],
    32: ['Cooked Noodles', 250, 'Noodles'],
};

const DESCRIPTIONS = {
    Salad: 'Fresh leaves and crisp vegetables, dressed to order.',
    Rolls: 'Rolled, stuffed and griddled until golden.',
    Deserts: 'Churned slow and served cold.',
    Sandwich: 'Stacked, pressed and cut corner to corner.',
    Cake: 'Baked fresh this morning.',
    'Pure Veg': 'Entirely vegetarian, cooked to order.',
    Pasta: 'Tossed through a sauce made in house.',
    Noodles: 'Wok-tossed with vegetables and a light sauce.',
};

if (!fs.existsSync(UPLOAD_DIR)) {
    console.error(`No uploads directory at ${UPLOAD_DIR}. Add the food photos first.`);
    process.exit(1);
}

/* One photo per food number; a repeat of the same number is left alone. */
const photoByNumber = new Map();
let duplicates = 0;

for (const file of fs.readdirSync(UPLOAD_DIR)) {
    const match = file.match(/food_(\d+)\.(png|jpe?g|webp|avif)$/i);
    if (!match) continue;

    const number = Number(match[1]);
    if (photoByNumber.has(number)) {
        duplicates += 1;
        continue;
    }
    photoByNumber.set(number, file);
}

if (photoByNumber.size === 0) {
    console.error(`No food_<n> photos found in ${UPLOAD_DIR}. Nothing to seed.`);
    process.exit(1);
}

console.log(`Found ${photoByNumber.size} photos${duplicates ? ` (${duplicates} duplicate(s) ignored)` : ''}`);

await connectDB();

let created = 0;
let skipped = 0;

for (const [number, image] of [...photoByNumber.entries()].sort((a, b) => a[0] - b[0])) {
    const entry = CATALOGUE[number];
    if (!entry) {
        console.log(`Skipped food_${number}: no catalogue entry`);
        skipped += 1;
        continue;
    }

    const [name, price, category] = entry;

    if (await foodModel.exists({ name })) {
        console.log(`Skipped ${name} (already on the menu)`);
        skipped += 1;
        continue;
    }

    await foodModel.create({
        name,
        description: DESCRIPTIONS[category],
        price,
        image,
        category,
        isAvailable: true,
    });
    console.log(`Created ${name} (${category}, Rs.${price})`);
    created += 1;
}

console.log(`\n${created} created, ${skipped} skipped. Menu now holds ${await foodModel.countDocuments()} dishes.`);

await mongoose.disconnect();
