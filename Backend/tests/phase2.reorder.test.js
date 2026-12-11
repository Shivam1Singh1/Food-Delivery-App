/** Phase 2, item 7: reordering a past order. */
import test, { before, after, describe } from 'node:test';
import assert from 'node:assert/strict';

import { startTestApp, makeClient } from './helpers/testApp.js';
import { createTracker, cleanup, seedUser, seedFood, seedOrder } from './helpers/seed.js';

let app;
let client;
const tracker = createTracker();

before(async () => {
    app = await startTestApp();
    client = makeClient(app.baseUrl);
});

after(async () => {
    const deleted = await cleanup(app.models, tracker);
    console.log(`      cleanup: deleted ${JSON.stringify(deleted)}`);
    await app.stop();
});

describe('ownership', () => {
    test("reordering someone else's order is rejected", async () => {
        const owner = await seedUser(app.models, tracker);
        const stranger = await seedUser(app.models, tracker);
        const food = await seedFood(app.models, tracker);
        const order = await seedOrder(app.models, tracker, owner, {
            items: [{ foodId: food._id, name: food.name, price: food.price, quantity: 1 }],
            payment: true,
        });

        const res = await client.post('/api/order/reorder', {
            body: { orderId: order._id.toString() },
            token: app.token(stranger._id),
        });

        const strangerFresh = await app.models.user.findById(stranger._id);
        console.log(`      stranger reorder -> ${res.status} "${res.body.message}"`);
        console.log(`      stranger cart -> ${JSON.stringify(strangerFresh.cartData)}`);

        assert.equal(res.status, 403);
        assert.deepEqual(strangerFresh.cartData, {}, 'nothing should reach the wrong cart');
    });

    test('an unauthenticated reorder is rejected', async () => {
        const owner = await seedUser(app.models, tracker);
        const order = await seedOrder(app.models, tracker, owner, { payment: true });

        const res = await client.post('/api/order/reorder', {
            body: { orderId: order._id.toString() },
        });

        console.log(`      no token -> ${res.status} "${res.body.message}"`);
        assert.equal(res.status, 401);
    });
});

describe('merging into the cart', () => {
    test('items are added to an existing cart at current prices', async () => {
        const cheaper = await seedFood(app.models, tracker, { name: 'Repriced Dish', price: 100 });
        const other = await seedFood(app.models, tracker, { name: 'Already In Cart', price: 50 });

        const customer = await seedUser(app.models, tracker, {
            cartData: { [other._id.toString()]: 1 },
        });
        const order = await seedOrder(app.models, tracker, customer, {
            // The order remembers the old price; the cart must use today's.
            items: [{ foodId: cheaper._id, name: 'Repriced Dish', price: 80, quantity: 2 }],
            payment: true,
        });

        await app.models.food.findByIdAndUpdate(cheaper._id, { price: 100 });

        const res = await client.post('/api/order/reorder', {
            body: { orderId: order._id.toString() },
            token: app.token(customer._id),
        });

        console.log(`      reorder -> ${res.status}`);
        console.log(`      added   -> ${JSON.stringify(res.body.added)}`);
        console.log(`      cart    -> ${JSON.stringify(res.body.cartData)}`);
        console.log(`      historic price ₹80, reorder reports ₹${res.body.added[0].price}`);

        assert.equal(res.status, 200);
        assert.equal(res.body.cartData[other._id.toString()], 1, 'existing line must survive');
        assert.equal(res.body.cartData[cheaper._id.toString()], 2);
        assert.equal(res.body.added[0].price, 100, 'must report the current price');
    });

    test('reordering twice adds again rather than replacing', async () => {
        const food = await seedFood(app.models, tracker);
        const customer = await seedUser(app.models, tracker);
        const order = await seedOrder(app.models, tracker, customer, {
            items: [{ foodId: food._id, name: food.name, price: food.price, quantity: 3 }],
            payment: true,
        });
        const token = app.token(customer._id);

        const first = await client.post('/api/order/reorder', {
            body: { orderId: order._id.toString() },
            token,
        });
        const second = await client.post('/api/order/reorder', {
            body: { orderId: order._id.toString() },
            token,
        });

        console.log(`      after 1st -> ${first.body.cartData[food._id.toString()]}`);
        console.log(`      after 2nd -> ${second.body.cartData[food._id.toString()]}`);

        assert.equal(first.body.cartData[food._id.toString()], 3);
        assert.equal(second.body.cartData[food._id.toString()], 6);
    });
});

describe('items that cannot be reordered', () => {
    test('a deleted dish is named as skipped and the rest still arrive', async () => {
        const surviving = await seedFood(app.models, tracker, { name: 'Still Here' });
        const doomed = await seedFood(app.models, tracker, { name: 'Discontinued Cake' });
        const customer = await seedUser(app.models, tracker);

        const order = await seedOrder(app.models, tracker, customer, {
            items: [
                { foodId: surviving._id, name: 'Still Here', price: 200, quantity: 1 },
                { foodId: doomed._id, name: 'Discontinued Cake', price: 300, quantity: 2 },
            ],
            payment: true,
        });

        await app.models.food.findByIdAndDelete(doomed._id);

        const res = await client.post('/api/order/reorder', {
            body: { orderId: order._id.toString() },
            token: app.token(customer._id),
        });

        console.log(`      reorder -> ${res.status}`);
        console.log(`      added   -> ${res.body.added.map((a) => a.name).join(', ')}`);
        console.log(`      skipped -> ${res.body.skipped.map((s) => `${s.name} (${s.reason})`).join(', ')}`);

        assert.equal(res.status, 200);
        assert.equal(res.body.added.length, 1);
        assert.equal(res.body.skipped.length, 1);
        // The order's own snapshot is what makes naming possible here.
        assert.equal(res.body.skipped[0].name, 'Discontinued Cake');
        assert.equal(res.body.skipped[0].reason, 'removed');
        assert.equal(res.body.cartData[surviving._id.toString()], 1);
    });

    test('an unavailable dish is named as skipped', async () => {
        const soldOut = await seedFood(app.models, tracker, {
            name: 'Sold Out Noodles',
            isAvailable: false,
        });
        const customer = await seedUser(app.models, tracker);
        const order = await seedOrder(app.models, tracker, customer, {
            items: [{ foodId: soldOut._id, name: 'Sold Out Noodles', price: 200, quantity: 1 }],
            payment: true,
        });

        const res = await client.post('/api/order/reorder', {
            body: { orderId: order._id.toString() },
            token: app.token(customer._id),
        });

        console.log(`      skipped -> ${JSON.stringify(res.body.skipped)}`);
        console.log(`      cart    -> ${JSON.stringify(res.body.cartData)}`);

        assert.equal(res.body.skipped.length, 1);
        assert.equal(res.body.skipped[0].name, 'Sold Out Noodles');
        assert.equal(res.body.skipped[0].reason, 'unavailable');
        assert.deepEqual(res.body.cartData, {}, 'an unavailable dish must not enter the cart');
    });
});

describe('the per-item cap', () => {
    test('hitting MAX_PER_ITEM is reported rather than applied silently', async () => {
        const { MAX_PER_ITEM } = await import('../config/constants.js');
        const food = await seedFood(app.models, tracker, { name: 'Popular Dish' });

        const customer = await seedUser(app.models, tracker, {
            cartData: { [food._id.toString()]: MAX_PER_ITEM - 1 },
        });
        const order = await seedOrder(app.models, tracker, customer, {
            items: [{ foodId: food._id, name: 'Popular Dish', price: 200, quantity: 10 }],
            payment: true,
        });

        const res = await client.post('/api/order/reorder', {
            body: { orderId: order._id.toString() },
            token: app.token(customer._id),
        });

        console.log(`      cart had ${MAX_PER_ITEM - 1}, order wanted 10 more`);
        console.log(`      cart now -> ${res.body.cartData[food._id.toString()]} (cap ${MAX_PER_ITEM})`);
        console.log(`      capped   -> ${JSON.stringify(res.body.capped)}`);
        console.log(`      added    -> ${JSON.stringify(res.body.added)}`);

        assert.equal(res.status, 200);
        assert.equal(res.body.cartData[food._id.toString()], MAX_PER_ITEM);
        assert.equal(res.body.capped.length, 1);
        assert.equal(res.body.capped[0].name, 'Popular Dish');
        assert.equal(res.body.capped[0].limit, MAX_PER_ITEM);
        assert.equal(res.body.capped[0].requested, MAX_PER_ITEM + 9);
        assert.equal(res.body.added[0].quantity, 1, 'only the one slot left was added');
    });

    test('a cart already at the cap reports capped and adds nothing', async () => {
        const { MAX_PER_ITEM } = await import('../config/constants.js');
        const food = await seedFood(app.models, tracker);
        const customer = await seedUser(app.models, tracker, {
            cartData: { [food._id.toString()]: MAX_PER_ITEM },
        });
        const order = await seedOrder(app.models, tracker, customer, {
            items: [{ foodId: food._id, name: food.name, price: 200, quantity: 2 }],
            payment: true,
        });

        const res = await client.post('/api/order/reorder', {
            body: { orderId: order._id.toString() },
            token: app.token(customer._id),
        });

        console.log(`      added=${JSON.stringify(res.body.added)} capped=${res.body.capped.length}`);
        assert.equal(res.body.added.length, 0);
        assert.equal(res.body.capped.length, 1);
        assert.equal(res.body.cartData[food._id.toString()], MAX_PER_ITEM);
    });
});
