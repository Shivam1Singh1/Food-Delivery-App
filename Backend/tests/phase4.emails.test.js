/** Phase 4, item 12: order emails. */
import test, { before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';

import { startTestApp, makeClient, makeWebhookSender } from './helpers/testApp.js';
import { createTracker, cleanup, seedUser, seedOrder, seedFood } from './helpers/seed.js';

let app;
let client;
let sendWebhook;
const tracker = createTracker();

const paidSession = (order, sessionId) => ({
    id: sessionId,
    payment_status: 'paid',
    status: 'complete',
    payment_intent: `pi_test_${order._id}`,
    metadata: { orderId: order._id.toString() },
});

before(async () => {
    app = await startTestApp();
    client = makeClient(app.baseUrl);
    sendWebhook = makeWebhookSender(app.baseUrl, app.stripeProbe);
});

beforeEach(() => {
    app.mail.reset();
    app.refunds.reset();
});

after(async () => {
    const deleted = await cleanup(app.models, tracker);
    console.log(`      cleanup: deleted ${JSON.stringify(deleted)}`);
    await app.stop();
});

describe('payment confirmation', () => {
    test('a duplicate webhook sends exactly one email', async () => {
        const user = await seedUser(app.models, tracker, { cartData: { x: 1 } });
        const sessionId = `cs_mail_dupe_${Date.now()}`;
        const order = await seedOrder(app.models, tracker, user, { stripeSessionId: sessionId });
        const session = paidSession(order, sessionId);
        app.sessions.set(sessionId, session);

        // The same event five times, as Stripe retries would deliver it.
        for (let attempt = 0; attempt < 5; attempt += 1) {
            await sendWebhook('checkout.session.completed', session);
        }
        await app.mail.settle();

        const confirmations = app.mail.of('confirmed');
        const fresh = await app.models.order.findById(order._id);

        console.log(`      5 identical webhooks -> ${confirmations.length} confirmation email(s)`);
        console.log(`      emailsSent on the order: ${JSON.stringify(fresh.emailsSent)}`);
        console.log(`      recipient: ${confirmations[0].to}`);

        assert.equal(confirmations.length, 1);
        assert.deepEqual(fresh.emailsSent, ['paid']);
        assert.equal(confirmations[0].to, order.address.email);
    });

    test('/verify and the webhook racing each other send one email', async () => {
        const user = await seedUser(app.models, tracker);
        const sessionId = `cs_mail_race_${Date.now()}`;
        const order = await seedOrder(app.models, tracker, user, { stripeSessionId: sessionId });
        const session = paidSession(order, sessionId);
        app.sessions.set(sessionId, session);

        await Promise.all([
            client.post('/api/order/verify', {
                body: { orderId: order._id.toString() },
                token: app.token(user._id),
            }),
            sendWebhook('checkout.session.completed', session),
        ]);
        await app.mail.settle();

        console.log(`      confirmations: ${app.mail.of('confirmed').length}`);
        assert.equal(app.mail.of('confirmed').length, 1);
    });
});

describe('a broken mail server', () => {
    test('payment still settles, and the claim is released for a later retry', async () => {
        const user = await seedUser(app.models, tracker, { cartData: { x: 2 } });
        const sessionId = `cs_mail_fail_${Date.now()}`;
        const order = await seedOrder(app.models, tracker, user, { stripeSessionId: sessionId });
        const session = paidSession(order, sessionId);
        app.sessions.set(sessionId, session);

        app.mail.failWith = 'SMTP connection refused';

        const verify = await client.post('/api/order/verify', {
            body: { orderId: order._id.toString() },
            token: app.token(user._id),
        });
        await app.mail.settle();

        const afterFailure = await app.models.order.findById(order._id);
        const owner = await app.models.user.findById(user._id);

        console.log(`      /verify -> ${verify.status} paid=${verify.body.paid}  (mail was failing)`);
        console.log(`      order   -> payment=${afterFailure.payment} status="${afterFailure.status}"`);
        console.log(`      cart cleared: ${JSON.stringify(owner.cartData)}`);
        console.log(`      emailsSent after the failure: ${JSON.stringify(afterFailure.emailsSent)}`);

        // The payment is unaffected by the mail problem.
        assert.equal(verify.status, 200);
        assert.equal(verify.body.paid, true);
        assert.equal(afterFailure.payment, true);
        assert.deepEqual(owner.cartData, {});
        // Released, so this is not recorded as sent.
        assert.deepEqual(afterFailure.emailsSent, []);

        // SMTP recovers, and the next event for this order delivers it.
        app.mail.failWith = null;
        await sendWebhook('checkout.session.completed', session);
        await app.mail.settle();

        const afterRecovery = await app.models.order.findById(order._id);
        console.log(`      after SMTP recovers -> ${app.mail.of('confirmed').length} confirmation(s)`);
        console.log(`      emailsSent now: ${JSON.stringify(afterRecovery.emailsSent)}`);

        assert.equal(app.mail.of('confirmed').length, 1);
        assert.deepEqual(afterRecovery.emailsSent, ['paid']);
    });

    test('a failing mail server does not break a status change or a webhook', async () => {
        const admin = await seedUser(app.models, tracker, { role: 'admin' });
        const user = await seedUser(app.models, tracker);
        const order = await seedOrder(app.models, tracker, user, {
            payment: true,
            status: 'Order Placed',
        });

        app.mail.failWith = 'mailbox unavailable';

        const status = await client.post('/api/order/status', {
            body: { orderId: order._id.toString(), status: 'Food Processing' },
            token: app.token(admin._id, 'admin'),
        });
        const hook = await sendWebhook('checkout.session.expired', {
            id: 'cs_irrelevant',
            status: 'expired',
            client_reference_id: order._id.toString(),
        });
        await app.mail.settle();

        const fresh = await app.models.order.findById(order._id);
        console.log(`      status change -> ${status.status} "${status.body.message}"`);
        console.log(`      webhook       -> ${hook.status}`);
        console.log(`      order status  -> "${fresh.status}" (paid, so the expiry was ignored)`);
        console.log(`      emailsSent    -> ${JSON.stringify(fresh.emailsSent)} (released after failure)`);

        assert.equal(status.status, 200);
        assert.equal(hook.status, 200);
        assert.equal(fresh.status, 'Food Processing');
        assert.deepEqual(fresh.emailsSent, []);
    });
});

describe('status, cancellation and refund emails', () => {
    test('each status an order reaches sends one email', async () => {
        const admin = await seedUser(app.models, tracker, { role: 'admin' });
        const adminToken = app.token(admin._id, 'admin');
        const user = await seedUser(app.models, tracker);
        const order = await seedOrder(app.models, tracker, user, {
            payment: true,
            status: 'Order Placed',
        });

        for (const status of ['Food Processing', 'Out for delivery', 'Delivered']) {
            await client.post('/api/order/status', {
                body: { orderId: order._id.toString(), status },
                token: adminToken,
            });
        }
        await app.mail.settle();

        const fresh = await app.models.order.findById(order._id);
        console.log(`      subjects sent:`);
        for (const message of app.mail.sent) console.log(`        - ${message.subject}`);
        console.log(`      emailsSent -> ${JSON.stringify(fresh.emailsSent)}`);

        assert.equal(app.mail.of('is now').length, 3);
        assert.deepEqual(fresh.emailsSent, [
            'status:Food Processing',
            'status:Out for delivery',
            'status:Delivered',
        ]);
    });

    test('a cancellation sends one cancellation email and one refund email', async () => {
        const user = await seedUser(app.models, tracker);
        const order = await seedOrder(app.models, tracker, user, {
            payment: true,
            status: 'Order Placed',
            stripePaymentIntentId: `pi_mail_cancel_${Date.now()}`,
        });

        await client.post('/api/order/cancel', {
            body: { orderId: order._id.toString() },
            token: app.token(user._id),
        });
        await app.mail.settle();

        const fresh = await app.models.order.findById(order._id);
        console.log(`      subjects sent:`);
        for (const message of app.mail.sent) console.log(`        - ${message.subject}`);
        console.log(`      emailsSent -> ${JSON.stringify(fresh.emailsSent)}`);

        assert.equal(app.mail.of('cancelled').length, 1);
        assert.equal(app.mail.of('Refund sent').length, 1);
        assert.deepEqual(fresh.emailsSent.sort(), ['cancelled', 'refund:succeeded']);
    });

    test('replayed refund webhooks send one refund email', async () => {
        const user = await seedUser(app.models, tracker);
        const paymentIntentId = `pi_mail_refund_${Date.now()}`;
        const order = await seedOrder(app.models, tracker, user, {
            payment: true,
            status: 'Order Placed',
            stripePaymentIntentId: paymentIntentId,
        });

        app.refunds.nextStatus = 'pending';
        await client.post('/api/order/cancel', {
            body: { orderId: order._id.toString() },
            token: app.token(user._id),
        });
        await app.mail.settle();

        const pending = await app.models.order.findById(order._id);
        console.log(`      refund pending -> refund emails so far: ${app.mail.of('Refund').length}`);
        assert.equal(app.mail.of('Refund').length, 0, 'a pending refund says nothing yet');

        const refundEvent = {
            id: pending.refund.stripeRefundId,
            status: 'succeeded',
            payment_intent: paymentIntentId,
        };
        for (let attempt = 0; attempt < 4; attempt += 1) {
            await sendWebhook('charge.refund.updated', refundEvent);
        }
        await app.mail.settle();

        const fresh = await app.models.order.findById(order._id);
        console.log(`      4 identical refund webhooks -> ${app.mail.of('Refund sent').length} email(s)`);
        console.log(`      emailsSent -> ${JSON.stringify(fresh.emailsSent)}`);

        assert.equal(app.mail.of('Refund sent').length, 1);
        assert.ok(fresh.emailsSent.includes('refund:succeeded'));
    });
});

describe('HTML escaping', () => {
    test('a dish name containing markup is escaped, not rendered', async () => {
        const nastyName = '<script>alert("xss")</script> & "Chips"';
        const food = await seedFood(app.models, tracker, { name: nastyName, price: 100 });
        const user = await seedUser(app.models, tracker, {
            cartData: { [food._id.toString()]: 1 },
        });
        const token = app.token(user._id);

        const placed = await client.post('/api/order/place', {
            body: {
                address: {
                    firstName: '<b>Mallory</b>',
                    lastName: "O'Brien",
                    email: 'mallory@example.test',
                    street: '1 Test Street',
                    city: 'Testville',
                    state: 'TS',
                    zipCode: '000001',
                    country: 'India',
                    phone: '9999999999',
                },
            },
            token,
        });

        const order = await app.models.order.findById(placed.body.orderId);
        tracker.orders.push(order._id);

        const sessionId = order.stripeSessionId;
        app.sessions.set(sessionId, paidSession(order, sessionId));
        await sendWebhook('checkout.session.completed', paidSession(order, sessionId));
        await app.mail.settle();

        const message = app.mail.of('confirmed').at(0);
        console.log(`      dish name stored: ${nastyName}`);
        console.log(`      html contains a raw <script> tag: ${message.html.includes('<script>')}`);
        console.log(`      html contains the escaped form:   ${message.html.includes('&lt;script&gt;')}`);
        console.log(`      customer name raw <b>: ${message.html.includes('<b>Mallory</b>')}`);
        console.log(`      customer name escaped: ${message.html.includes('&lt;b&gt;Mallory&lt;/b&gt;')}`);

        assert.equal(message.html.includes('<script>'), false, 'markup must not survive');
        assert.ok(message.html.includes('&lt;script&gt;'));
        assert.equal(message.html.includes('<b>Mallory</b>'), false);
        assert.ok(message.html.includes('&lt;b&gt;Mallory&lt;/b&gt;'));
        assert.ok(message.html.includes('&amp;'), 'ampersands escaped too');
    });
});

describe('without SMTP configured', () => {
    test('sends become no-ops rather than errors', async () => {
        const { isMailEnabled } = await import('../utils/mailer.js');
        const { sendMail } = await import('../utils/mailer.js');
        const { config } = await import('../config/env.js');

        // The suite configures a host; prove the off-switch is the host itself.
        const realHost = config.smtp.host;
        config.smtp.host = '';

        const result = await sendMail({
            to: 'nobody@example.test',
            subject: 'should not send',
            html: '<p>x</p>',
            text: 'x',
            key: 'probe',
        });

        config.smtp.host = realHost;

        console.log(`      with SMTP_HOST empty -> isMailEnabled()=false, skipped=${result.skipped}`);
        console.log(`      nothing was captured: ${app.mail.of('should not send').length === 0}`);

        assert.equal(result.skipped, true);
        assert.equal(app.mail.of('should not send').length, 0);
        assert.equal(isMailEnabled(), true, 'restored for the rest of the suite');
    });
});
