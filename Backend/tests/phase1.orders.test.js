/**
 * Phase 1: payment settlement and order-status transitions.
 *
 *  - markOrderPaid claims an order with one conditional write, so /verify and
 *    the webhook racing each other count a promo exactly once
 *  - an expired checkout cancels an unpaid order and never a paid one
 *  - status moves forward only, and Delivered/Cancelled are final
 */
import test, { before, after, describe } from 'node:test';
import assert from 'node:assert/strict';

import { startTestApp, makeClient, makeWebhookSender } from './helpers/testApp.js';
import { createTracker, cleanup, seedUser, seedOrder, seedPromo } from './helpers/seed.js';

let app;
let client;
let sendWebhook;
const tracker = createTracker();

before(async () => {
    app = await startTestApp();
    client = makeClient(app.baseUrl);
    sendWebhook = makeWebhookSender(app.baseUrl, app.stripeProbe);
});

after(async () => {
    const deleted = await cleanup(app.models, tracker);
    console.log(`      cleanup: deleted ${JSON.stringify(deleted)}`);
    await app.stop();
});

describe('payment settlement', () => {
    test('/verify and the webhook racing each other count the promo once', async () => {
        const user = await seedUser(app.models, tracker, { cartData: { pending: 2 } });
        const promo = await seedPromo(app.models, tracker);
        const sessionId = `cs_test_race_${Date.now()}`;
        const order = await seedOrder(app.models, tracker, user, {
            promoCode: promo.code,
            stripeSessionId: sessionId,
        });

        app.sessions.set(sessionId, {
            id: sessionId,
            payment_status: 'paid',
            status: 'complete',
            metadata: { orderId: order._id.toString() },
        });

        const [verify, hook] = await Promise.all([
            client.post('/api/order/verify', {
                body: { orderId: order._id.toString() },
                token: app.token(user._id),
            }),
            sendWebhook('checkout.session.completed', app.sessions.get(sessionId)),
        ]);

        const settled = await app.models.order.findById(order._id);
        const usedPromo = await app.models.promo.findById(promo._id);
        const owner = await app.models.user.findById(user._id);

        console.log(`      /verify -> ${verify.status} paid=${verify.body.paid}`);
        console.log(`      webhook -> ${hook.status}`);
        console.log(`      order   -> payment=${settled.payment} status="${settled.status}"`);
        console.log(`      promo   -> usedCount=${usedPromo.usedCount}`);
        console.log(`      cart    -> ${JSON.stringify(owner.cartData)}`);

        assert.equal(verify.status, 200);
        assert.equal(verify.body.paid, true);
        assert.equal(hook.status, 200);
        assert.equal(settled.payment, true);
        // Phase 3: payment no longer advances the status -- the order waits in
        // 'Order Placed' so the customer still has a window to cancel.
        assert.equal(settled.status, 'Order Placed');
        assert.equal(usedPromo.usedCount, 1, 'promo usage was double-counted');
        assert.deepEqual(owner.cartData, {});
    });

    test('a replayed webhook stays idempotent', async () => {
        const user = await seedUser(app.models, tracker);
        const promo = await seedPromo(app.models, tracker);
        const sessionId = `cs_test_replay_${Date.now()}`;
        const order = await seedOrder(app.models, tracker, user, {
            promoCode: promo.code,
            stripeSessionId: sessionId,
        });

        const session = {
            id: sessionId,
            payment_status: 'paid',
            status: 'complete',
            metadata: { orderId: order._id.toString() },
        };
        app.sessions.set(sessionId, session);

        const replays = await Promise.all([
            sendWebhook('checkout.session.completed', session),
            sendWebhook('checkout.session.completed', session),
            sendWebhook('checkout.session.completed', session),
        ]);

        const usedPromo = await app.models.promo.findById(promo._id);
        console.log(`      3 webhooks -> ${replays.map((r) => r.status).join(', ')}`);
        console.log(`      promo -> usedCount=${usedPromo.usedCount}`);
        assert.equal(usedPromo.usedCount, 1);
    });
});

describe('expired checkout sessions', () => {
    test('an expiry carrying only client_reference_id still cancels the order', async () => {
        const user = await seedUser(app.models, tracker);
        const order = await seedOrder(app.models, tracker, user, {
            stripeSessionId: `cs_test_exp_${Date.now()}`,
        });

        const res = await sendWebhook('checkout.session.expired', {
            id: order.stripeSessionId,
            status: 'expired',
            client_reference_id: order._id.toString(),
        });

        const fresh = await app.models.order.findById(order._id);
        console.log(`      webhook -> ${res.status}, order status="${fresh.status}"`);

        assert.equal(res.status, 200);
        assert.equal(fresh.status, 'Cancelled');
        assert.equal(fresh.payment, false);
    });

    test('an expiry for a paid order leaves it untouched', async () => {
        const user = await seedUser(app.models, tracker);
        const order = await seedOrder(app.models, tracker, user, {
            payment: true,
            status: 'Out for delivery',
            stripeSessionId: `cs_test_paidexp_${Date.now()}`,
        });

        await sendWebhook('checkout.session.expired', {
            id: order.stripeSessionId,
            status: 'expired',
            metadata: { orderId: order._id.toString() },
        });

        const fresh = await app.models.order.findById(order._id);
        console.log(`      order -> status="${fresh.status}" payment=${fresh.payment}`);

        assert.equal(fresh.status, 'Out for delivery');
        assert.equal(fresh.payment, true);
    });
});

describe('order status transitions', () => {
    test('backward, post-final and unpaid moves are all rejected with 409', async () => {
        const admin = await seedUser(app.models, tracker, { role: 'admin' });
        const adminToken = app.token(admin._id, 'admin');
        const customer = await seedUser(app.models, tracker);

        const delivered = await seedOrder(app.models, tracker, customer, {
            payment: true,
            status: 'Delivered',
        });
        const onTheWay = await seedOrder(app.models, tracker, customer, {
            payment: true,
            status: 'Out for delivery',
        });
        const cancelled = await seedOrder(app.models, tracker, customer, {
            payment: true,
            status: 'Cancelled',
        });
        const unpaid = await seedOrder(app.models, tracker, customer, { payment: false });

        const rejected = [
            ['Delivered        -> Food Processing', delivered, 'Food Processing'],
            ['Delivered        -> Cancelled', delivered, 'Cancelled'],
            ['Out for delivery -> Order Placed', onTheWay, 'Order Placed'],
            ['Cancelled        -> Food Processing', cancelled, 'Food Processing'],
            ['unpaid           -> Food Processing', unpaid, 'Food Processing'],
        ];

        for (const [label, order, status] of rejected) {
            const res = await client.post('/api/order/status', {
                body: { orderId: order._id.toString(), status },
                token: adminToken,
            });
            console.log(`      ${label} -> ${res.status} "${res.body.message}"`);
            assert.equal(res.status, 409, label);
        }
    });

    test('forward moves are accepted, including ones that skip a step', async () => {
        const admin = await seedUser(app.models, tracker, { role: 'admin' });
        const adminToken = app.token(admin._id, 'admin');
        const customer = await seedUser(app.models, tracker);

        const stepwise = await seedOrder(app.models, tracker, customer, {
            payment: true,
            status: 'Out for delivery',
        });
        const skipping = await seedOrder(app.models, tracker, customer, {
            payment: true,
            status: 'Order Placed',
        });

        const next = await client.post('/api/order/status', {
            body: { orderId: stepwise._id.toString(), status: 'Delivered' },
            token: adminToken,
        });
        const skip = await client.post('/api/order/status', {
            body: { orderId: skipping._id.toString(), status: 'Out for delivery' },
            token: adminToken,
        });

        console.log(`      Out for delivery -> Delivered       : ${next.status}`);
        console.log(`      Order Placed     -> Out for delivery: ${skip.status}`);

        assert.equal(next.status, 200);
        assert.equal(next.body.data.status, 'Delivered');
        assert.equal(skip.status, 200);
        assert.equal(skip.body.data.status, 'Out for delivery');
    });

    test('two concurrent updates leave one winner and a valid status', async () => {
        const admin = await seedUser(app.models, tracker, { role: 'admin' });
        const adminToken = app.token(admin._id, 'admin');
        const customer = await seedUser(app.models, tracker);
        const order = await seedOrder(app.models, tracker, customer, {
            payment: true,
            status: 'Order Placed',
        });

        const [first, second] = await Promise.all([
            client.post('/api/order/status', {
                body: { orderId: order._id.toString(), status: 'Food Processing' },
                token: adminToken,
            }),
            client.post('/api/order/status', {
                body: { orderId: order._id.toString(), status: 'Delivered' },
                token: adminToken,
            }),
        ]);

        const fresh = await app.models.order.findById(order._id);
        console.log(`      -> Food Processing: ${first.status} "${first.body.message}"`);
        console.log(`      -> Delivered      : ${second.status} "${second.body.message}"`);
        console.log(`      final status      : "${fresh.status}"`);

        assert.deepEqual([first.status, second.status].sort(), [200, 409]);
        assert.ok(['Food Processing', 'Delivered'].includes(fresh.status));
    });
});

describe('runtime config', () => {
    test('/api/config serves the categories, statuses and legal transitions', async () => {
        const { body } = await client.get('/api/config');
        const { categories, orderStatuses, statusTransitions } = body.data;

        console.log(`      categories    : ${categories.join(', ')}`);
        console.log(`      orderStatuses : ${orderStatuses.join(' -> ')}`);
        for (const [from, to] of Object.entries(statusTransitions)) {
            console.log(`      ${from.padEnd(17)} -> [${to.join(', ')}]`);
        }

        assert.equal(categories.length, 8);
        assert.deepEqual(statusTransitions.Delivered, []);
        assert.deepEqual(statusTransitions.Cancelled, []);
        assert.deepEqual(statusTransitions['Out for delivery'], ['Delivered', 'Cancelled']);
    });
});
