/** Phase 3, item 8: saved addresses. */
import test, { before, after, describe } from 'node:test';
import assert from 'node:assert/strict';

import { startTestApp, makeClient } from './helpers/testApp.js';
import { createTracker, cleanup, seedUser, seedFood } from './helpers/seed.js';

let app;
let client;
const tracker = createTracker();

const ADDRESS = {
    firstName: 'Asha',
    lastName: 'Rao',
    email: 'asha@example.test',
    street: '12 Market Road',
    city: 'Pune',
    state: 'MH',
    zipCode: '411001',
    country: 'India',
    phone: '9876543210',
};

before(async () => {
    app = await startTestApp();
    client = makeClient(app.baseUrl);
});

after(async () => {
    const deleted = await cleanup(app.models, tracker);
    console.log(`      cleanup: deleted ${JSON.stringify(deleted)}`);
    await app.stop();
});

describe('address CRUD', () => {
    test('add, edit, set default and delete', async () => {
        const user = await seedUser(app.models, tracker);
        const token = app.token(user._id);

        const first = await client.post('/api/user/addresses/add', {
            body: { address: ADDRESS, label: 'Home' },
            token,
        });
        console.log(`      add 1st -> ${first.status}, isDefault=${first.body.data[0].isDefault}`);
        assert.equal(first.status, 201);
        assert.equal(first.body.data[0].isDefault, true, 'the first address becomes the default');

        const second = await client.post('/api/user/addresses/add', {
            body: { address: { ...ADDRESS, street: '9 Hill Lane' }, label: 'Office' },
            token,
        });
        const [home, office] = second.body.data;
        console.log(`      add 2nd -> ${second.status}, defaults=${second.body.data.filter((a) => a.isDefault).length}`);
        assert.equal(office.isDefault, false, 'a second address does not steal the default');

        const edited = await client.post('/api/user/addresses/update', {
            body: { addressId: office._id, address: { ...ADDRESS, city: 'Mumbai' }, label: 'Work' },
            token,
        });
        const editedOffice = edited.body.data.find((a) => a._id === office._id);
        console.log(`      edit    -> ${edited.status}, city="${editedOffice.city}" label="${editedOffice.label}"`);
        assert.equal(edited.status, 200);
        assert.equal(editedOffice.city, 'Mumbai');

        const madeDefault = await client.post('/api/user/addresses/default', {
            body: { addressId: office._id },
            token,
        });
        const defaults = madeDefault.body.data.filter((a) => a.isDefault);
        console.log(`      default -> ${madeDefault.status}, exactly one default: ${defaults.length === 1}, id matches: ${defaults[0]._id === office._id}`);
        assert.equal(defaults.length, 1, 'exactly one default at a time');
        assert.equal(defaults[0]._id, office._id);

        const removed = await client.post('/api/user/addresses/remove', {
            body: { addressId: office._id },
            token,
        });
        console.log(`      delete  -> ${removed.status}, ${removed.body.data.length} left, promoted default: ${removed.body.data[0].isDefault}`);
        assert.equal(removed.status, 200);
        assert.equal(removed.body.data.length, 1);
        assert.equal(removed.body.data[0]._id, home._id);
        assert.equal(removed.body.data[0].isDefault, true, 'deleting the default promotes another');
    });

    test('an incomplete address is rejected', async () => {
        const user = await seedUser(app.models, tracker);
        const res = await client.post('/api/user/addresses/add', {
            body: { address: { firstName: 'Only', lastName: 'Name' } },
            token: app.token(user._id),
        });

        console.log(`      incomplete -> ${res.status} "${res.body.message}"`);
        assert.equal(res.status, 400);
        assert.match(res.body.message, /Missing address fields/);
    });

    test('an edit cannot blank a required field', async () => {
        const user = await seedUser(app.models, tracker);
        const token = app.token(user._id);
        const added = await client.post('/api/user/addresses/add', {
            body: { address: ADDRESS },
            token,
        });

        const res = await client.post('/api/user/addresses/update', {
            body: { addressId: added.body.data[0]._id, address: { city: '   ' } },
            token,
        });

        console.log(`      blank city -> ${res.status} "${res.body.message}"`);
        assert.equal(res.status, 400);
    });
});

describe('ownership', () => {
    test("another user's address cannot be read, edited, defaulted or deleted", async () => {
        const owner = await seedUser(app.models, tracker);
        const stranger = await seedUser(app.models, tracker);

        const added = await client.post('/api/user/addresses/add', {
            body: { address: ADDRESS, label: 'Private' },
            token: app.token(owner._id),
        });
        const addressId = added.body.data[0]._id;
        const strangerToken = app.token(stranger._id);

        const list = await client.get('/api/user/addresses', { token: strangerToken });
        console.log(`      stranger list -> ${list.status}, ${list.body.data.length} addresses`);
        assert.deepEqual(list.body.data, [], "a stranger sees none of the owner's addresses");

        for (const route of ['update', 'default', 'remove']) {
            const res = await client.post(`/api/user/addresses/${route}`, {
                body: { addressId, address: { ...ADDRESS, city: 'Hijacked' } },
                token: strangerToken,
            });
            console.log(`      stranger ${route.padEnd(7)} -> ${res.status} "${res.body.message}"`);
            assert.equal(res.status, 404, `${route} must not reach another user's address`);
        }

        const ownerList = await client.get('/api/user/addresses', { token: app.token(owner._id) });
        console.log(`      owner's address intact: city="${ownerList.body.data[0].city}"`);
        assert.equal(ownerList.body.data[0].city, 'Pune');
    });

    test('addresses require authentication', async () => {
        const res = await client.get('/api/user/addresses');
        console.log(`      no token -> ${res.status} "${res.body.message}"`);
        assert.equal(res.status, 401);
    });
});

describe('checkout with a saved address', () => {
    test('placing an order with addressId snapshots it, and a later edit does not change the order', async () => {
        const food = await seedFood(app.models, tracker, { price: 300 });
        const user = await seedUser(app.models, tracker, {
            cartData: { [food._id.toString()]: 1 },
        });
        const token = app.token(user._id);

        const added = await client.post('/api/user/addresses/add', {
            body: { address: ADDRESS },
            token,
        });
        const addressId = added.body.data[0]._id;

        const placed = await client.post('/api/order/place', {
            body: { addressId },
            token,
        });
        console.log(`      place with addressId -> ${placed.status}`);
        assert.equal(placed.status, 200);

        const order = await app.models.order.findById(placed.body.orderId);
        tracker.orders.push(order._id);
        console.log(`      order address street="${order.address.street}" city="${order.address.city}"`);
        assert.equal(order.address.street, '12 Market Road');
        // The saved subdocument's own id and label must not leak into the order.
        assert.equal(order.address._id, undefined);
        assert.equal(order.address.label, undefined);

        await client.post('/api/user/addresses/update', {
            body: { addressId, address: { ...ADDRESS, street: '77 New Street', city: 'Nagpur' } },
            token,
        });

        const afterEdit = await app.models.order.findById(order._id);
        console.log(`      saved address now "77 New Street", order still "${afterEdit.address.street}"`);
        assert.equal(afterEdit.address.street, '12 Market Road');
        assert.equal(afterEdit.address.city, 'Pune');
    });

    test("another user's addressId cannot be used at checkout", async () => {
        const owner = await seedUser(app.models, tracker);
        const added = await client.post('/api/user/addresses/add', {
            body: { address: ADDRESS },
            token: app.token(owner._id),
        });

        const food = await seedFood(app.models, tracker);
        const attacker = await seedUser(app.models, tracker, {
            cartData: { [food._id.toString()]: 1 },
        });

        const res = await client.post('/api/order/place', {
            body: { addressId: added.body.data[0]._id },
            token: app.token(attacker._id),
        });

        console.log(`      foreign addressId -> ${res.status} "${res.body.message}"`);
        assert.equal(res.status, 404);
        assert.equal(await app.models.order.countDocuments({ userId: attacker._id }), 0);
    });
});
