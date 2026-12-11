/**
 * Shared test harness.
 *
 * Every test file gets its own throwaway mongod and its own database, so a run
 * can never reach a real cluster: MONGODB_URI is overwritten here before any
 * app module is imported, and the connection name is asserted afterwards.
 * The Stripe secrets are dummies and no Stripe HTTP call is ever made -- the
 * checkout-session reads are stubbed in-process.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';

const BACKEND_ROOT = path.resolve(import.meta.dirname, '..', '..');

export const TEST_DB = 'food-del-test';
export const WEBHOOK_SECRET = 'whsec_test_only';

/** The real uploads folder, which tests must never read, write or delete in. */
export const REAL_UPLOAD_DIR = path.join(BACKEND_ROOT, 'uploads');

const fromBackend = (specifier) =>
    import(pathToFileURL(path.join(BACKEND_ROOT, specifier)).href);

/**
 * Boots a mongod, an Express app and a Stripe stub, and returns everything a
 * test needs to drive them.
 */
export const startTestApp = async () => {
    const mongod = await MongoMemoryServer.create({ instance: { dbName: TEST_DB } });

    /*
     * Set before the first app import. dotenv does not overwrite variables that
     * are already present, so these win over whatever Backend/.env holds --
     * which is what keeps a real database and real keys out of the tests.
     */
    process.env.MONGODB_URI = mongod.getUri(TEST_DB);
    process.env.JWT_SECRET = 'test-jwt-secret';
    process.env.STRIPE_SECRET_KEY = 'sk_test_dummy';
    process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
    process.env.NODE_ENV = 'test';
    process.env.DELIVERY_FEE = '120';

    /*
     * Rate limits raised out of the way: every request in a run comes from
     * 127.0.0.1, so production limits would throttle the suite itself. A test
     * that wants to prove a limiter trips sets these before calling, and these
     * defaults do not overwrite it.
     */
    process.env.RATE_LIMIT_AUTH_MAX ??= '10000';
    process.env.RATE_LIMIT_RESET_MAX ??= '10000';
    process.env.RATE_LIMIT_API_MAX ??= '10000';

    /*
     * Uploads go to a temporary folder for the duration of the run. Without
     * this, a test that posts an image would write into Backend/uploads and a
     * test of the delete path would unlink a real menu photo.
     */
    const uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'food-del-test-uploads-'));
    process.env.UPLOAD_DIR = uploadDir;

    /*
     * The ESM build specifically: stripe ships both, package.json "main" points
     * at the CJS one, and the controllers do `import 'stripe'` -- so patching
     * the CJS copy would leave the real HTTP call in place.
     */
    const Stripe = (await fromBackend('node_modules/stripe/esm/stripe.esm.node.js')).default;
    const stripeProbe = new Stripe('sk_test_probe');

    const sessions = new Map();
    const sessionsProto = Object.getPrototypeOf(stripeProbe.checkout.sessions);

    sessionsProto.retrieve = async (id) => {
        if (!sessions.has(id)) throw new Error(`stub: unknown checkout session ${id}`);
        return sessions.get(id);
    };
    sessionsProto.create = async (params) => {
        const id = `cs_test_${sessions.size + 1}_${Date.now()}`;
        const session = {
            id,
            url: `https://stripe.test/checkout/${id}`,
            payment_status: 'unpaid',
            status: 'open',
            client_reference_id: params.client_reference_id,
            metadata: params.metadata,
        };
        sessions.set(id, session);
        return session;
    };
    // Any method still reaching the network is a harness bug, not a silent pass.
    sessionsProto._makeRequest = () => {
        throw new Error('stub bypassed: a real Stripe HTTP call was attempted');
    };
    Object.getPrototypeOf(stripeProbe.coupons).create = async (params) => ({
        id: `coupon_test_${Date.now()}`,
        ...params,
    });

    /*
     * Refund stub. `refunds.nextStatus` controls what Stripe "reports",
     * `refunds.failWith` makes the create call throw, and `refunds.existing`
     * lets a test pretend Stripe already holds a refund for a payment.
     * Every idempotency key is recorded so a test can assert they differ.
     */
    const refunds = {
        nextStatus: 'succeeded',
        failWith: null,
        existing: new Map(), // paymentIntentId -> refund[]
        created: [],
        idempotencyKeys: [],
        listCalls: 0,
        reset() {
            this.nextStatus = 'succeeded';
            this.failWith = null;
            this.existing.clear();
            this.created.length = 0;
            this.idempotencyKeys.length = 0;
            this.listCalls = 0;
        },
    };

    const refundsProto = Object.getPrototypeOf(stripeProbe.refunds);

    refundsProto.list = async ({ payment_intent: paymentIntent }) => {
        refunds.listCalls += 1;
        return { data: refunds.existing.get(paymentIntent) ?? [] };
    };

    refundsProto.create = async (params, options) => {
        refunds.idempotencyKeys.push(options?.idempotencyKey ?? null);

        if (refunds.failWith) {
            const error = new Error(refunds.failWith);
            error.type = 'StripeInvalidRequestError';
            throw error;
        }

        const refund = {
            id: `re_test_${refunds.created.length + 1}_${Date.now()}`,
            status: refunds.nextStatus,
            payment_intent: params.payment_intent,
            amount: params.amount,
            failure_reason: refunds.nextStatus === 'failed' ? 'test_failure_reason' : undefined,
        };

        refunds.created.push(refund);
        const forIntent = refunds.existing.get(params.payment_intent) ?? [];
        forIntent.push(refund);
        refunds.existing.set(params.payment_intent, forIntent);

        return refund;
    };

    /*
     * Mail stub. SMTP_HOST is set so the mailer is switched on, then
     * nodemailer's factory is replaced before the app imports anything -- the
     * mailer builds its transport lazily, so this is what it picks up.
     *
     * `mail.failWith` makes a send throw, which is how the tests check that a
     * broken mail server cannot break a payment.
     */
    process.env.SMTP_HOST = 'smtp.test.invalid';
    process.env.MAIL_FROM = 'orders@test.invalid';

    const mail = {
        sent: [],
        failWith: null,
        reset() {
            this.sent.length = 0;
            this.failWith = null;
        },
        /*
         * Waits for queued sends to finish.
         *
         * A queued send is not just a microtask: it claims the email with a
         * database write, sends, and on failure writes again to release the
         * claim. So this waits on real timers rather than setImmediate ticks,
         * and keeps waiting while anything is still arriving.
         */
        async settle({ quietMs = 60, maxMs = 2000 } = {}) {
            const deadline = Date.now() + maxMs;
            let lastCount = -1;
            let stableSince = Date.now();

            while (Date.now() < deadline) {
                await new Promise((resolve) => setTimeout(resolve, 20));

                if (this.sent.length !== lastCount) {
                    lastCount = this.sent.length;
                    stableSince = Date.now();
                } else if (Date.now() - stableSince >= quietMs) {
                    return;
                }
            }
        },
        of(subjectFragment) {
            return this.sent.filter((message) => message.subject.includes(subjectFragment));
        },
    };

    /*
     * The ESM build specifically. nodemailer's exports map sends `import` to
     * dist/esm and `require` to dist/cjs, and the mailer uses a bare import --
     * so patching the CJS copy would leave the real SMTP factory in place.
     */
    const nodemailer = (await fromBackend('node_modules/nodemailer/dist/esm/nodemailer.js'))
        .default;

    nodemailer.createTransport = () => ({
        sendMail: async (message) => {
            if (mail.failWith) throw new Error(mail.failWith);
            mail.sent.push(message);
            return { messageId: `test-${mail.sent.length}` };
        },
    });

    const { createApp } = await fromBackend('app.js');
    const { connectDB } = await fromBackend('config/db.js');
    const mongoose = (await fromBackend('node_modules/mongoose/index.js')).default;

    await connectDB();
    assert.equal(
        mongoose.connection.name,
        TEST_DB,
        `tests must run against ${TEST_DB}, not ${mongoose.connection.name}`
    );

    const server = createApp().listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const jwt = (await fromBackend('node_modules/jsonwebtoken/index.js')).default;

    const { UPLOAD_DIR } = await fromBackend('config/paths.js');
    assert.equal(UPLOAD_DIR, uploadDir, 'the app must resolve uploads to the temp directory');
    assert.notEqual(UPLOAD_DIR, REAL_UPLOAD_DIR, 'tests must not use the real uploads directory');

    return {
        baseUrl,
        mongoose,
        sessions,
        refunds,
        mail,
        stripeProbe,
        uploadDir,
        /** Filenames currently sitting in the temporary uploads directory. */
        async uploadedFiles() {
            return (await fs.readdir(uploadDir)).sort();
        },
        models: {
            user: (await fromBackend('models/userModel.js')).default,
            food: (await fromBackend('models/foodModel.js')).default,
            order: (await fromBackend('models/orderModel.js')).default,
            promo: (await fromBackend('models/promoModel.js')).default,
        },
        token: (id, role = 'user') =>
            jwt.sign({ id: String(id), role }, process.env.JWT_SECRET, { expiresIn: '1h' }),
        async stop() {
            server.close();
            await mongoose.disconnect();
            await mongod.stop();
            // Only ever the temp directory, asserted above.
            await fs.rm(uploadDir, { recursive: true, force: true });
        },
    };
};

/** JSON request helper. Returns the status alongside the parsed body. */
export const makeClient = (baseUrl) => {
    const request = async (method, routePath, { body, token, form, headers: extra } = {}) => {
        const headers = {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...extra,
        };
        let payload;

        if (form) {
            payload = form; // FormData sets its own content-type boundary.
        } else if (body !== undefined) {
            headers['Content-Type'] = 'application/json';
            payload = JSON.stringify(body);
        }

        const res = await fetch(`${baseUrl}${routePath}`, { method, headers, body: payload });
        const text = await res.text();

        let parsed;
        try {
            parsed = JSON.parse(text);
        } catch {
            parsed = { raw: text };
        }

        return { status: res.status, body: parsed };
    };

    return {
        get: (routePath, options) => request('GET', routePath, options),
        post: (routePath, options) => request('POST', routePath, options),
    };
};

/** Fires a genuinely signed webhook, so signature verification is exercised. */
export const makeWebhookSender = (baseUrl, stripeProbe) => async (type, sessionObject) => {
    const payload = JSON.stringify({
        id: `evt_test_${Date.now()}`,
        type,
        data: { object: sessionObject },
    });
    const signature = stripeProbe.webhooks.generateTestHeaderString({
        payload,
        secret: WEBHOOK_SECRET,
    });

    const res = await fetch(`${baseUrl}/api/order/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'stripe-signature': signature },
        body: payload,
    });

    return { status: res.status, body: await res.json() };
};
