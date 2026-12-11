/** Phase 3, item 9: customer and admin cancellation, refunds and retries. */
import test, { before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';

import { startTestApp, makeClient, makeWebhookSender } from './helpers/testApp.js';
import { createTracker, cleanup, seedUser, seedOrder, seedPromo } from './helpers/seed.js';

let app;
let client;
let sendWebhook;
const tracker = createTracker();

/** A paid order sitting in the cancellable window. */
const seedPaidOrder = async (user, overrides = {}) =>
    seedOrder(app.models, tracker, user, {
        payment: true,
        status: 'Order Placed',
        stripePaymentIntentId: `pi_test_${Date.now()}_${Math.round(performance.now() * 1000)}`,
        amount: 520,
        ...overrides,
    });

before(async () => {
    app = await startTestApp();
    client = makeClient(app.baseUrl);
    sendWebhook = makeWebhookSender(app.baseUrl, app.stripeProbe);
});

beforeEach(() => {
    app.refunds.reset();
});

after(async () => {
    const deleted = await cleanup(app.models, tracker);
    console.log(`      cleanup: deleted ${JSON.stringify(deleted)}`);
    await app.stop();
});

describe('the cancellable window', () => {
    test('a paid order stays "Order Placed" so it can still be cancelled', async () => {
        const user = await seedUser(app.models, tracker, { cartData: { x: 1 } });
        const sessionId = `cs_test_window_${Date.now()}`;
        const order = await seedOrder(app.models, tracker, user, {
            stripeSessionId: sessionId,
        });

        const session = {
            id: sessionId,
            payment_status: 'paid',
            status: 'complete',
            payment_intent: 'pi_test_from_webhook',
            metadata: { orderId: order._id.toString() },
        };
        app.sessions.set(sessionId, session);

        await sendWebhook('checkout.session.completed', session);

        const paid = await app.models.order.findById(order._id);
        console.log(`      after payment -> status="${paid.status}" payment=${paid.payment}`);
        console.log(`      payment intent captured: ${paid.stripePaymentIntentId}`);

        assert.equal(paid.payment, true);
        assert.equal(paid.status, 'Order Placed', 'the kitchen has not started yet');
        assert.equal(paid.stripePaymentIntentId, 'pi_test_from_webhook');
    });

    test('cancelling is refused once preparation has started', async () => {
        const user = await seedUser(app.models, tracker);
        const order = await seedPaidOrder(user, { status: 'Food Processing' });

        const res = await client.post('/api/order/cancel', {
            body: { orderId: order._id.toString() },
            token: app.token(user._id),
        });

        console.log(`      cancel while "Food Processing" -> ${res.status} "${res.body.message}"`);
        assert.equal(res.status, 409);
        assert.equal(app.refunds.created.length, 0, 'no refund should be attempted');
    });
});

describe('ownership', () => {
    test("another user's order cannot be cancelled", async () => {
        const owner = await seedUser(app.models, tracker);
        const stranger = await seedUser(app.models, tracker);
        const order = await seedPaidOrder(owner);

        const res = await client.post('/api/order/cancel', {
            body: { orderId: order._id.toString() },
            token: app.token(stranger._id),
        });

        const fresh = await app.models.order.findById(order._id);
        console.log(`      stranger cancel -> ${res.status} "${res.body.message}"`);
        console.log(`      order status unchanged: "${fresh.status}", refunds created: ${app.refunds.created.length}`);

        assert.equal(res.status, 403);
        assert.equal(fresh.status, 'Order Placed');
        assert.equal(app.refunds.created.length, 0);
    });
});

describe('double cancel', () => {
    test('two simultaneous cancels refund once and restore the promo once', async () => {
        const promo = await seedPromo(app.models, tracker, { usedCount: 4 });
        const user = await seedUser(app.models, tracker);
        const order = await seedPaidOrder(user, { promoCode: promo.code, discount: 100 });
        const token = app.token(user._id);

        const [a, b] = await Promise.all([
            client.post('/api/order/cancel', { body: { orderId: order._id.toString() }, token }),
            client.post('/api/order/cancel', { body: { orderId: order._id.toString() }, token }),
        ]);

        const fresh = await app.models.order.findById(order._id);
        const freshPromo = await app.models.promo.findById(promo._id);

        console.log(`      cancel A -> ${a.status} "${a.body.message}"`);
        console.log(`      cancel B -> ${b.status} "${b.body.message}"`);
        console.log(`      refunds created: ${app.refunds.created.length}`);
        console.log(`      promo usedCount: 4 -> ${freshPromo.usedCount}`);
        console.log(`      order -> status="${fresh.status}" refund="${fresh.refund.status}" attempts=${fresh.refund.attempts}`);

        assert.deepEqual([a.status, b.status].sort(), [200, 409], 'exactly one cancel wins');
        assert.equal(app.refunds.created.length, 1, 'the customer must not be refunded twice');
        assert.equal(freshPromo.usedCount, 3, 'the promo use comes back exactly once');
        assert.equal(fresh.status, 'Cancelled');
        assert.equal(fresh.refund.status, 'succeeded');
    });
});

describe('cancel racing an admin status change', () => {
    test('one of the two wins and the order never ends up in an invalid state', async () => {
        const admin = await seedUser(app.models, tracker, { role: 'admin' });
        const user = await seedUser(app.models, tracker);
        const order = await seedPaidOrder(user);

        const [cancel, advance] = await Promise.all([
            client.post('/api/order/cancel', {
                body: { orderId: order._id.toString() },
                token: app.token(user._id),
            }),
            client.post('/api/order/status', {
                body: { orderId: order._id.toString(), status: 'Food Processing' },
                token: app.token(admin._id, 'admin'),
            }),
        ]);

        const fresh = await app.models.order.findById(order._id);

        console.log(`      customer cancel      -> ${cancel.status} "${cancel.body.message}"`);
        console.log(`      admin Food Processing -> ${advance.status} "${advance.body.message}"`);
        console.log(`      final status "${fresh.status}", refund "${fresh.refund.status}", refunds created ${app.refunds.created.length}`);

        assert.deepEqual([cancel.status, advance.status].sort(), [200, 409], 'exactly one wins');

        if (cancel.status === 200) {
            assert.equal(fresh.status, 'Cancelled');
            assert.equal(app.refunds.created.length, 1, 'the winner refunds');
        } else {
            assert.equal(fresh.status, 'Food Processing');
            assert.equal(fresh.refund.status, 'none', 'a loser must not leave a refund behind');
            assert.equal(app.refunds.created.length, 0);
        }
    });
});

describe('failed refunds and retries', () => {
    test('a failed refund is recorded, never shown as refunded, and can be retried', async () => {
        const admin = await seedUser(app.models, tracker, { role: 'admin' });
        const promo = await seedPromo(app.models, tracker, { usedCount: 2 });
        const user = await seedUser(app.models, tracker);
        const order = await seedPaidOrder(user, { promoCode: promo.code });

        app.refunds.failWith = 'Stripe is unavailable';

        const cancel = await client.post('/api/order/cancel', {
            body: { orderId: order._id.toString() },
            token: app.token(user._id),
        });

        const afterFailure = await app.models.order.findById(order._id);
        console.log(`      cancel -> ${cancel.status} refundStatus=${cancel.body.refundStatus}`);
        console.log(`      order  -> status="${afterFailure.status}" refund="${afterFailure.refund.status}"`);
        console.log(`      recorded error: "${afterFailure.refund.lastError}"`);

        assert.equal(cancel.status, 200, 'the cancellation itself still succeeds');
        assert.equal(afterFailure.status, 'Cancelled');
        assert.equal(afterFailure.refund.status, 'failed');
        assert.notEqual(afterFailure.refund.status, 'succeeded');
        assert.equal(afterFailure.refund.lastError, 'Stripe is unavailable');

        // Now Stripe recovers.
        app.refunds.failWith = null;

        const retry = await client.post('/api/order/refund/retry', {
            body: { orderId: order._id.toString() },
            token: app.token(admin._id, 'admin'),
        });

        const afterRetry = await app.models.order.findById(order._id);
        const freshPromo = await app.models.promo.findById(promo._id);

        console.log(`      retry  -> ${retry.status} refundStatus=${retry.body.refundStatus}`);
        console.log(`      order  -> refund="${afterRetry.refund.status}" attempts=${afterRetry.refund.attempts}`);
        console.log(`      idempotency keys used: ${JSON.stringify(app.refunds.idempotencyKeys)}`);
        console.log(`      promo usedCount: 2 -> ${freshPromo.usedCount} (restored once, not twice)`);

        assert.equal(retry.status, 200);
        assert.equal(afterRetry.refund.status, 'succeeded');
        assert.equal(afterRetry.refund.lastError, null);
        assert.equal(freshPromo.usedCount, 1, 'the retry must not restore the promo again');

        // Attempt-scoped keys: a fixed one would make Stripe replay the failure.
        const keys = app.refunds.idempotencyKeys;
        assert.equal(new Set(keys).size, keys.length, 'each attempt uses its own key');
    });

    test('two admins retrying at once reach Stripe only once', async () => {
        const admin = await seedUser(app.models, tracker, { role: 'admin' });
        const user = await seedUser(app.models, tracker);
        const order = await seedPaidOrder(user);

        app.refunds.failWith = 'temporary outage';
        await client.post('/api/order/cancel', {
            body: { orderId: order._id.toString() },
            token: app.token(user._id),
        });
        app.refunds.failWith = null;
        app.refunds.created.length = 0;

        const adminToken = app.token(admin._id, 'admin');
        const [a, b] = await Promise.all([
            client.post('/api/order/refund/retry', { body: { orderId: order._id.toString() }, token: adminToken }),
            client.post('/api/order/refund/retry', { body: { orderId: order._id.toString() }, token: adminToken }),
        ]);

        const fresh = await app.models.order.findById(order._id);
        console.log(`      retry A -> ${a.status} "${a.body.message}"`);
        console.log(`      retry B -> ${b.status} "${b.body.message}"`);
        console.log(`      refunds created: ${app.refunds.created.length}`);

        assert.deepEqual([a.status, b.status].sort(), [200, 409], 'only one retry claims the refund');
        assert.equal(app.refunds.created.length, 1);
        assert.equal(fresh.refund.status, 'succeeded');
    });

    test('a refund left pending by a stopped process can be retried once it is stale', async () => {
        const admin = await seedUser(app.models, tracker, { role: 'admin' });
        const adminToken = app.token(admin._id, 'admin');
        const user = await seedUser(app.models, tracker);
        const order = await seedPaidOrder(user);

        // The shape a process that died right after claiming would leave.
        await app.models.order.updateOne(
            { _id: order._id },
            {
                $set: {
                    status: 'Cancelled',
                    promoRestored: true,
                    'refund.status': 'pending',
                    'refund.attempts': 1,
                    'refund.lastAttemptAt': new Date(),
                },
            }
        );

        const tooSoon = await client.post('/api/order/refund/retry', {
            body: { orderId: order._id.toString() },
            token: adminToken,
        });
        console.log(`      retry while fresh  -> ${tooSoon.status} "${tooSoon.body.message}"`);
        assert.equal(tooSoon.status, 409, 'an in-flight refund is not retried immediately');

        // Age the claim past the staleness window.
        await app.models.order.updateOne(
            { _id: order._id },
            { $set: { 'refund.lastAttemptAt': new Date(Date.now() - 10 * 60 * 1000) } }
        );

        const stale = await client.post('/api/order/refund/retry', {
            body: { orderId: order._id.toString() },
            token: adminToken,
        });
        const fresh = await app.models.order.findById(order._id);

        console.log(`      retry once stale   -> ${stale.status} refundStatus=${stale.body.refundStatus}`);
        console.log(`      refund now "${fresh.refund.status}"`);

        assert.equal(stale.status, 200);
        assert.equal(fresh.refund.status, 'succeeded');
    });

    test('a retry is refused once the refund has succeeded', async () => {
        const admin = await seedUser(app.models, tracker, { role: 'admin' });
        const user = await seedUser(app.models, tracker);
        const order = await seedPaidOrder(user);

        await client.post('/api/order/cancel', {
            body: { orderId: order._id.toString() },
            token: app.token(user._id),
        });

        const res = await client.post('/api/order/refund/retry', {
            body: { orderId: order._id.toString() },
            token: app.token(admin._id, 'admin'),
        });

        console.log(`      retry after success -> ${res.status} "${res.body.message}"`);
        assert.equal(res.status, 409);
    });

    test('only an admin can retry a refund', async () => {
        const user = await seedUser(app.models, tracker);
        const order = await seedPaidOrder(user);

        const res = await client.post('/api/order/refund/retry', {
            body: { orderId: order._id.toString() },
            token: app.token(user._id),
        });

        console.log(`      customer retry -> ${res.status} "${res.body.message}"`);
        assert.equal(res.status, 403);
    });
});

describe('a refund Stripe already holds', () => {
    test('an existing pending or succeeded refund is adopted, never duplicated', async () => {
        const user = await seedUser(app.models, tracker);
        const paymentIntentId = `pi_test_existing_${Date.now()}`;
        const order = await seedPaidOrder(user, { stripePaymentIntentId: paymentIntentId });

        // Stripe already has one, for instance issued from the dashboard.
        app.refunds.existing.set(paymentIntentId, [
            { id: 're_already_there', status: 'pending', payment_intent: paymentIntentId, amount: 52000 },
        ]);

        const res = await client.post('/api/order/cancel', {
            body: { orderId: order._id.toString() },
            token: app.token(user._id),
        });

        const fresh = await app.models.order.findById(order._id);
        console.log(`      cancel -> ${res.status} refundStatus=${res.body.refundStatus}`);
        console.log(`      adopted refund id: ${fresh.refund.stripeRefundId}`);
        console.log(`      refunds created: ${app.refunds.created.length}`);

        assert.equal(app.refunds.created.length, 0, 'no second refund may be created');
        assert.equal(fresh.refund.stripeRefundId, 're_already_there');
        assert.equal(fresh.refund.status, 'pending', 'pending at Stripe stays pending here');
    });
});

describe('refund status from Stripe', () => {
    test('a pending refund is not reported as succeeded', async () => {
        const user = await seedUser(app.models, tracker);
        const order = await seedPaidOrder(user);

        app.refunds.nextStatus = 'pending';

        const res = await client.post('/api/order/cancel', {
            body: { orderId: order._id.toString() },
            token: app.token(user._id),
        });

        const fresh = await app.models.order.findById(order._id);
        console.log(`      cancel -> refundStatus=${res.body.refundStatus}, message "${res.body.message}"`);
        console.log(`      stored refund status: "${fresh.refund.status}"`);

        assert.equal(fresh.refund.status, 'pending');
        assert.notEqual(fresh.refund.status, 'succeeded');
    });

    test('a webhook promotes a pending refund to succeeded', async () => {
        const user = await seedUser(app.models, tracker);
        const order = await seedPaidOrder(user);

        app.refunds.nextStatus = 'pending';
        await client.post('/api/order/cancel', {
            body: { orderId: order._id.toString() },
            token: app.token(user._id),
        });

        const pending = await app.models.order.findById(order._id);
        const refundId = pending.refund.stripeRefundId;

        const hook = await sendWebhook('charge.refund.updated', {
            id: refundId,
            status: 'succeeded',
            payment_intent: pending.stripePaymentIntentId,
        });

        const fresh = await app.models.order.findById(order._id);
        console.log(`      before webhook -> "${pending.refund.status}"`);
        console.log(`      webhook ${hook.status} -> "${fresh.refund.status}"`);

        assert.equal(fresh.refund.status, 'succeeded');
    });

    test('a webhook can fail a refund that looked succeeded', async () => {
        const user = await seedUser(app.models, tracker);
        const order = await seedPaidOrder(user);

        await client.post('/api/order/cancel', {
            body: { orderId: order._id.toString() },
            token: app.token(user._id),
        });

        const succeeded = await app.models.order.findById(order._id);
        assert.equal(succeeded.refund.status, 'succeeded');

        await sendWebhook('refund.failed', {
            id: succeeded.refund.stripeRefundId,
            status: 'failed',
            failure_reason: 'declined_by_bank',
            payment_intent: succeeded.stripePaymentIntentId,
        });

        const fresh = await app.models.order.findById(order._id);
        console.log(`      after refund.failed -> "${fresh.refund.status}", error "${fresh.refund.lastError}"`);

        assert.equal(fresh.refund.status, 'failed');
        assert.equal(fresh.refund.lastError, 'declined_by_bank');
    });
});

describe('legacy orders without a payment intent', () => {
    test('the payment intent is retrieved from the checkout session', async () => {
        const user = await seedUser(app.models, tracker);
        const sessionId = `cs_test_legacy_${Date.now()}`;

        // Paid before stripePaymentIntentId existed: session id only.
        const order = await seedPaidOrder(user, {
            stripePaymentIntentId: undefined,
            stripeSessionId: sessionId,
        });
        await app.models.order.updateOne(
            { _id: order._id },
            { $unset: { stripePaymentIntentId: '' } }
        );

        app.sessions.set(sessionId, {
            id: sessionId,
            payment_status: 'paid',
            status: 'complete',
            payment_intent: 'pi_test_backfilled',
        });

        const res = await client.post('/api/order/cancel', {
            body: { orderId: order._id.toString() },
            token: app.token(user._id),
        });

        const fresh = await app.models.order.findById(order._id);
        console.log(`      cancel -> ${res.status} refundStatus=${res.body.refundStatus}`);
        console.log(`      backfilled payment intent: ${fresh.stripePaymentIntentId}`);
        console.log(`      refund created against: ${app.refunds.created[0]?.payment_intent}`);

        assert.equal(res.status, 200);
        assert.equal(fresh.stripePaymentIntentId, 'pi_test_backfilled');
        assert.equal(app.refunds.created[0].payment_intent, 'pi_test_backfilled');
        assert.equal(fresh.refund.status, 'succeeded');
    });
});

describe('promo restore floor', () => {
    test('usedCount never goes below zero', async () => {
        const promo = await seedPromo(app.models, tracker, { usedCount: 0 });
        const user = await seedUser(app.models, tracker);
        const order = await seedPaidOrder(user, { promoCode: promo.code, discount: 100 });

        const res = await client.post('/api/order/cancel', {
            body: { orderId: order._id.toString() },
            token: app.token(user._id),
        });

        const fresh = await app.models.promo.findById(promo._id);
        console.log(`      cancel -> ${res.status}; promo usedCount started at 0, now ${fresh.usedCount}`);

        assert.equal(res.status, 200);
        assert.equal(fresh.usedCount, 0, 'must not go negative');
    });
});

describe('admin cancellation', () => {
    test('an admin cancel refunds through the same path', async () => {
        const admin = await seedUser(app.models, tracker, { role: 'admin' });
        const promo = await seedPromo(app.models, tracker, { usedCount: 3 });
        const user = await seedUser(app.models, tracker);
        const order = await seedPaidOrder(user, {
            status: 'Out for delivery',
            promoCode: promo.code,
        });

        const res = await client.post('/api/order/status', {
            body: { orderId: order._id.toString(), status: 'Cancelled' },
            token: app.token(admin._id, 'admin'),
        });

        const fresh = await app.models.order.findById(order._id);
        const freshPromo = await app.models.promo.findById(promo._id);

        console.log(`      admin cancel -> ${res.status} "${res.body.message}"`);
        console.log(`      order -> status="${fresh.status}" cancelledBy="${fresh.cancelledBy}" refund="${fresh.refund.status}"`);
        console.log(`      refunds created: ${app.refunds.created.length}, promo 3 -> ${freshPromo.usedCount}`);

        assert.equal(res.status, 200);
        assert.equal(fresh.status, 'Cancelled');
        assert.equal(fresh.cancelledBy, 'admin');
        assert.equal(fresh.refund.status, 'succeeded');
        assert.equal(app.refunds.created.length, 1);
        assert.equal(freshPromo.usedCount, 2);
    });
});
