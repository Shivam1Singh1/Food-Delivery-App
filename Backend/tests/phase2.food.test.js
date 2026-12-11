/**
 * Phase 2, item 6: editing a dish, availability, and the uploads directory.
 *
 * Every upload in here lands in a temporary folder (see testApp.js), so the
 * real Backend/uploads is never written to or deleted from.
 */
import test, { before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

import { startTestApp, makeClient, REAL_UPLOAD_DIR } from './helpers/testApp.js';
import { createTracker, cleanup, seedUser, seedFood, seedOrder } from './helpers/seed.js';

let app;
let client;
let adminToken;
let userToken;
const tracker = createTracker();

/** A one-pixel PNG, enough to satisfy multer's mime filter. */
const pngBytes = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
    'base64'
);

const imageForm = (fields, { filename = 'replacement.png' } = {}) => {
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
    form.append('image', new Blob([pngBytes], { type: 'image/png' }), filename);
    return form;
};

before(async () => {
    app = await startTestApp();
    client = makeClient(app.baseUrl);

    const admin = await seedUser(app.models, tracker, { role: 'admin' });
    const customer = await seedUser(app.models, tracker);
    adminToken = app.token(admin._id, 'admin');
    userToken = app.token(customer._id);

    console.log(`      uploads dir for this run: ${path.basename(app.uploadDir)}`);
});

after(async () => {
    const deleted = await cleanup(app.models, tracker);
    console.log(`      cleanup: deleted ${JSON.stringify(deleted)}`);
    await app.stop();
});

describe('authorisation on /api/food/update', () => {
    test('a non-admin upload is rejected and leaves no file behind', async () => {
        const food = await seedFood(app.models, tracker);
        const before = await app.uploadedFiles();

        const res = await client.post('/api/food/update', {
            form: imageForm({ id: food._id.toString(), name: 'Hacked' }),
            token: userToken,
        });

        const after = await app.uploadedFiles();
        const fresh = await app.models.food.findById(food._id);

        console.log(`      non-admin edit -> ${res.status} "${res.body.message}"`);
        console.log(`      uploads before=${before.length} after=${after.length}`);
        console.log(`      dish name unchanged: "${fresh.name}"`);

        assert.equal(res.status, 403);
        assert.deepEqual(after, before, 'a rejected request must not leave a file in uploads');
        assert.notEqual(fresh.name, 'Hacked');
    });

    test('an unauthenticated upload is rejected and leaves no file behind', async () => {
        const food = await seedFood(app.models, tracker);
        const before = await app.uploadedFiles();

        const res = await client.post('/api/food/update', {
            form: imageForm({ id: food._id.toString(), name: 'Anonymous' }),
        });

        const after = await app.uploadedFiles();
        console.log(`      no token -> ${res.status} "${res.body.message}"`);
        console.log(`      uploads before=${before.length} after=${after.length}`);

        assert.equal(res.status, 401);
        assert.deepEqual(after, before);
    });
});

describe('validation', () => {
    test('an invalid price is rejected and the uploaded file is discarded', async () => {
        const food = await seedFood(app.models, tracker, { price: 250 });
        const before = await app.uploadedFiles();

        const res = await client.post('/api/food/update', {
            form: imageForm({ id: food._id.toString(), price: '-5' }),
            token: adminToken,
        });

        const after = await app.uploadedFiles();
        const fresh = await app.models.food.findById(food._id);

        console.log(`      price=-5 -> ${res.status} "${res.body.message}"`);
        console.log(`      uploads before=${before.length} after=${after.length}`);
        console.log(`      price still ${fresh.price}, image still "${fresh.image}"`);

        assert.equal(res.status, 400);
        assert.deepEqual(after, before, 'the discarded upload must not survive a 400');
        assert.equal(fresh.price, 250);
        assert.equal(fresh.image, food.image);
    });

    test('a non-boolean isAvailable is rejected rather than coerced', async () => {
        const food = await seedFood(app.models, tracker);

        const res = await client.post('/api/food/update', {
            body: { id: food._id.toString(), isAvailable: 'maybe' },
            token: adminToken,
        });

        console.log(`      isAvailable="maybe" -> ${res.status} "${res.body.message}"`);
        assert.equal(res.status, 400);
    });

    test('the string "false" disables a dish instead of reading as true', async () => {
        const food = await seedFood(app.models, tracker);

        // Multipart always sends strings, which is how Boolean("false") used to
        // flip this the wrong way.
        const res = await client.post('/api/food/update', {
            form: imageForm({ id: food._id.toString(), isAvailable: 'false' }),
            token: adminToken,
        });

        const fresh = await app.models.food.findById(food._id);
        console.log(`      isAvailable="false" -> ${res.status}, stored ${fresh.isAvailable}`);

        assert.equal(res.status, 200);
        assert.equal(fresh.isAvailable, false);
    });
});

describe('image replacement', () => {
    test('the new image is stored and the old file is deleted', async () => {
        const original = 'original-image.png';
        await fs.writeFile(path.join(app.uploadDir, original), pngBytes);
        const food = await seedFood(app.models, tracker, { image: original });

        const res = await client.post('/api/food/update', {
            form: imageForm({ id: food._id.toString(), name: 'Renamed Dish' }),
            token: adminToken,
        });

        const fresh = await app.models.food.findById(food._id);
        const files = await app.uploadedFiles();

        console.log(`      update -> ${res.status}, image "${original}" -> "${fresh.image}"`);
        console.log(`      old file still present: ${files.includes(original)}`);
        console.log(`      new file present: ${files.includes(fresh.image)}`);

        assert.equal(res.status, 200);
        assert.notEqual(fresh.image, original);
        assert.equal(fresh.name, 'Renamed Dish');
        assert.ok(files.includes(fresh.image), 'the new image should be on disk');
        assert.ok(!files.includes(original), 'the old image should have been deleted');
    });

    test('an edit without an image keeps the existing one', async () => {
        const kept = 'kept-image.png';
        await fs.writeFile(path.join(app.uploadDir, kept), pngBytes);
        const food = await seedFood(app.models, tracker, { image: kept });

        const res = await client.post('/api/food/update', {
            body: { id: food._id.toString(), price: 321 },
            token: adminToken,
        });

        const fresh = await app.models.food.findById(food._id);
        const files = await app.uploadedFiles();

        console.log(`      no-image edit -> ${res.status}, image "${fresh.image}", price ${fresh.price}`);
        assert.equal(res.status, 200);
        assert.equal(fresh.image, kept);
        assert.equal(fresh.price, 321);
        assert.ok(files.includes(kept));
    });

    test('the real uploads directory was never touched', async () => {
        // Guard on the harness itself: the app must resolve somewhere else.
        const { UPLOAD_DIR } = await import('../config/paths.js');
        console.log(`      app UPLOAD_DIR is the temp dir: ${UPLOAD_DIR === app.uploadDir}`);
        console.log(`      real uploads dir untouched: ${UPLOAD_DIR !== REAL_UPLOAD_DIR}`);
        assert.equal(UPLOAD_DIR, app.uploadDir);
        assert.notEqual(UPLOAD_DIR, REAL_UPLOAD_DIR);
    });
});

describe('availability and the cart', () => {
    test('adding an unavailable dish is blocked, removing it still works', async () => {
        const food = await seedFood(app.models, tracker, { isAvailable: false });
        const customer = await seedUser(app.models, tracker, {
            cartData: { [food._id.toString()]: 2 },
        });
        const token = app.token(customer._id);

        const add = await client.post('/api/cart/add', {
            body: { itemId: food._id.toString() },
            token,
        });
        const remove = await client.post('/api/cart/remove', {
            body: { itemId: food._id.toString() },
            token,
        });

        console.log(`      add    -> ${add.status} "${add.body.message}"`);
        console.log(`      remove -> ${remove.status}, cart now ${JSON.stringify(remove.body.cartData)}`);

        assert.equal(add.status, 409);
        assert.match(add.body.message, /out of stock/i);
        assert.equal(remove.status, 200);
        assert.equal(remove.body.cartData[food._id.toString()], 1);
    });

    test('a dish with no isAvailable field at all can still be added', async () => {
        // Written straight through the driver, so the field is genuinely absent
        // rather than defaulted by the schema.
        const inserted = await app.models.food.collection.insertOne({
            name: 'Legacy Dish',
            description: 'Saved before isAvailable existed',
            price: 150,
            image: 'legacy.png',
            category: 'Salad',
            ratingAverage: 0,
            ratingCount: 0,
            ratings: [],
            createdAt: new Date(),
            updatedAt: new Date(),
        });
        tracker.foods.push(inserted.insertedId);

        const raw = await app.models.food.collection.findOne({ _id: inserted.insertedId });
        const customer = await seedUser(app.models, tracker);

        const add = await client.post('/api/cart/add', {
            body: { itemId: inserted.insertedId.toString() },
            token: app.token(customer._id),
        });

        console.log(`      stored doc has isAvailable key: ${'isAvailable' in raw}`);
        console.log(`      add -> ${add.status} "${add.body.message}"`);

        assert.equal('isAvailable' in raw, false);
        assert.equal(add.status, 200);
    });
});

describe('availability and checkout', () => {
    const address = {
        firstName: 'Test',
        lastName: 'Customer',
        email: 'customer@example.test',
        street: '1 Test Street',
        city: 'Testville',
        state: 'TS',
        zipCode: '000001',
        country: 'India',
        phone: '9999999999',
    };

    test('checkout names the unavailable dish and leaves it in the cart', async () => {
        const available = await seedFood(app.models, tracker, { price: 100 });
        const unavailable = await seedFood(app.models, tracker, {
            name: 'Sold Out Pasta',
            isAvailable: false,
        });
        const customer = await seedUser(app.models, tracker, {
            cartData: {
                [available._id.toString()]: 1,
                [unavailable._id.toString()]: 2,
            },
        });

        const res = await client.post('/api/order/place', {
            body: { address },
            token: app.token(customer._id),
        });

        const fresh = await app.models.user.findById(customer._id);
        console.log(`      place -> ${res.status} "${res.body.message}"`);
        console.log(`      cart still holds the unavailable dish: ${
            fresh.cartData[unavailable._id.toString()] === 2
        }`);

        assert.equal(res.status, 409);
        assert.match(res.body.message, /Sold Out Pasta/);
        assert.match(res.body.message, /out of stock/i);
        assert.equal(fresh.cartData[unavailable._id.toString()], 2, 'must not be silently dropped');
    });

    test('a deleted dish is pruned, reported by count, and the retry succeeds', async () => {
        const available = await seedFood(app.models, tracker, { price: 100 });
        const doomed = await seedFood(app.models, tracker);
        const doomedId = doomed._id.toString();

        const customer = await seedUser(app.models, tracker, {
            cartData: { [available._id.toString()]: 2, [doomedId]: 1 },
        });
        const token = app.token(customer._id);

        // Removed from the menu while it sat in the cart.
        await app.models.food.findByIdAndDelete(doomed._id);

        const first = await client.post('/api/order/place', { body: { address }, token });
        const afterFirst = await app.models.user.findById(customer._id);

        console.log(`      1st place -> ${first.status} "${first.body.message}"`);
        console.log(`      deleted id pruned from cart: ${!(doomedId in afterFirst.cartData)}`);

        assert.equal(first.status, 409);
        assert.match(first.body.message, /no longer on the menu/i);
        assert.equal(doomedId in afterFirst.cartData, false, 'the dead id should be pruned');

        // The point of pruning: the next attempt is not blocked by it again.
        const second = await client.post('/api/order/place', { body: { address }, token });
        console.log(`      2nd place -> ${second.status}, session_url present: ${Boolean(second.body.session_url)}`);

        assert.equal(second.status, 200);
        assert.ok(second.body.session_url);

        const placed = await app.models.order.findOne({ userId: customer._id });
        if (placed) tracker.orders.push(placed._id);
        assert.equal(placed.items.length, 1);
        assert.equal(placed.subtotal, 200);
    });
});

describe('order history', () => {
    test('editing a dish does not change an order already placed', async () => {
        const food = await seedFood(app.models, tracker, { name: 'Before Edit', price: 200 });
        const customer = await seedUser(app.models, tracker);
        const order = await seedOrder(app.models, tracker, customer, {
            items: [{ foodId: food._id, name: 'Before Edit', price: 200, quantity: 2 }],
            subtotal: 400,
            amount: 520,
            payment: true,
            status: 'Delivered',
        });

        await client.post('/api/food/update', {
            body: { id: food._id.toString(), name: 'After Edit', price: 999 },
            token: adminToken,
        });

        const fresh = await app.models.order.findById(order._id);
        console.log(`      dish is now "After Edit" at ₹999`);
        console.log(`      order still says "${fresh.items[0].name}" at ₹${fresh.items[0].price}, total ₹${fresh.amount}`);

        assert.equal(fresh.items[0].name, 'Before Edit');
        assert.equal(fresh.items[0].price, 200);
        assert.equal(fresh.amount, 520);
    });
});

describe('guest cart merge', () => {
    test('one bad entry does not stop the others, and skips are reported', async () => {
        const good = await seedFood(app.models, tracker, { name: 'Mergeable Salad' });
        const soldOut = await seedFood(app.models, tracker, {
            name: 'Sold Out Roll',
            isAvailable: false,
        });
        const deleted = await seedFood(app.models, tracker);
        const deletedId = deleted._id.toString();
        await app.models.food.findByIdAndDelete(deleted._id);

        const customer = await seedUser(app.models, tracker);

        const res = await client.post('/api/cart/merge', {
            body: {
                cartData: {
                    [good._id.toString()]: 2,
                    [soldOut._id.toString()]: 1,
                    [deletedId]: 3,
                    'not-an-object-id': 1,
                },
            },
            token: app.token(customer._id),
        });

        console.log(`      merge -> ${res.status}, merged=${res.body.merged}`);
        for (const entry of res.body.skipped) {
            console.log(`      skipped: ${entry.name ?? entry.itemId} (${entry.reason})`);
        }
        console.log(`      cart -> ${JSON.stringify(res.body.cartData)}`);

        assert.equal(res.status, 200);
        assert.equal(res.body.merged, 1, 'the good item must still merge');
        assert.equal(res.body.cartData[good._id.toString()], 2);
        assert.equal(res.body.skipped.length, 3);

        const reasons = res.body.skipped.map((entry) => entry.reason).sort();
        assert.deepEqual(reasons, ['invalid', 'removed', 'unavailable']);

        const named = res.body.skipped.find((entry) => entry.reason === 'unavailable');
        assert.equal(named.name, 'Sold Out Roll', 'an unavailable item should be nameable');
    });
});
