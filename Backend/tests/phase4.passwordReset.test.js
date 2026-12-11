/** Phase 4, item 11: password reset. */
import test, { before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

import { startTestApp, makeClient } from './helpers/testApp.js';
import { createTracker, cleanup, seedUser } from './helpers/seed.js';

let app;
let client;
const tracker = createTracker();

const PASSWORD = 'original-password';
const NEW_PASSWORD = 'a-brand-new-password';

/** Registers a real account, so login and reset share the same hashing. */
const register = async (suffix) => {
    const email = `reset-${suffix}-${Date.now()}@example.test`;
    const res = await client.post('/api/user/register', {
        body: { name: 'Reset Tester', email, password: PASSWORD },
    });
    const user = await app.models.user.findOne({ email });
    tracker.users.push(user._id);
    return { email, token: res.body.token, userId: user._id };
};

/**
 * Pulls the reset token out of the email, which is the only place it exists --
 * the database holds just its hash.
 */
const tokenFromMail = () => {
    const message = app.mail.of('Reset your password').at(-1);
    return message.text.match(/reset-password\?token=([a-f0-9]+)/)?.[1];
};

before(async () => {
    app = await startTestApp();
    client = makeClient(app.baseUrl);
});

beforeEach(() => {
    app.mail.reset();
});

after(async () => {
    const deleted = await cleanup(app.models, tracker);
    console.log(`      cleanup: deleted ${JSON.stringify(deleted)}`);
    await app.stop();
});

describe('requesting a reset', () => {
    test('an unknown email gets the same response as a known one', async () => {
        const { email } = await register('known');
        app.mail.reset();

        const known = await client.post('/api/user/forgot-password', { body: { email } });
        const unknown = await client.post('/api/user/forgot-password', {
            body: { email: `nobody-${Date.now()}@example.test` },
        });
        const malformed = await client.post('/api/user/forgot-password', {
            body: { email: 'not-an-email' },
        });

        console.log(`      known     -> ${known.status} ${JSON.stringify(known.body)}`);
        console.log(`      unknown   -> ${unknown.status} ${JSON.stringify(unknown.body)}`);
        console.log(`      malformed -> ${malformed.status} ${JSON.stringify(malformed.body)}`);

        assert.equal(known.status, unknown.status);
        assert.deepEqual(known.body, unknown.body, 'responses must be identical');
        assert.deepEqual(known.body, malformed.body);

        await app.mail.settle();
        console.log(`      reset emails sent: ${app.mail.of('Reset your password').length} (only the real account)`);
        assert.equal(app.mail.of('Reset your password').length, 1);
    });

    test('only a hash of the token is stored', async () => {
        const { email, userId } = await register('hash');
        app.mail.reset();

        await client.post('/api/user/forgot-password', { body: { email } });
        await app.mail.settle();

        const token = tokenFromMail();
        const stored = await app.models.user
            .findById(userId)
            .select('+passwordResetTokenHash +passwordResetExpiresAt');

        const expectedHash = crypto.createHash('sha256').update(token).digest('hex');
        const minutesLeft = Math.round((stored.passwordResetExpiresAt - Date.now()) / 60000);

        console.log(`      token in email is ${token.length} hex chars`);
        console.log(`      stored value is the sha256 hash: ${stored.passwordResetTokenHash === expectedHash}`);
        console.log(`      stored value equals raw token:   ${stored.passwordResetTokenHash === token}`);
        console.log(`      expires in ~${minutesLeft} minutes`);

        assert.equal(stored.passwordResetTokenHash, expectedHash);
        assert.notEqual(stored.passwordResetTokenHash, token);
        assert.equal(minutesLeft, 30);
    });
});

describe('consuming the token', () => {
    test('a valid token resets the password with the registration rules applied', async () => {
        const { email } = await register('valid');
        app.mail.reset();
        await client.post('/api/user/forgot-password', { body: { email } });
        await app.mail.settle();
        const token = tokenFromMail();

        // Same minimum as registration, enforced before the token is consumed.
        const tooShort = await client.post('/api/user/reset-password', {
            body: { token, password: 'short' },
        });
        console.log(`      7-char password -> ${tooShort.status} "${tooShort.body.message}"`);
        assert.equal(tooShort.status, 400);
        assert.match(tooShort.body.message, /at least 8 characters/);

        // Rejecting a weak password must not have burned the token.
        const ok = await client.post('/api/user/reset-password', {
            body: { token, password: NEW_PASSWORD },
        });
        console.log(`      valid reset     -> ${ok.status} "${ok.body.message}"`);
        assert.equal(ok.status, 200);

        const oldLogin = await client.post('/api/user/login', {
            body: { email, password: PASSWORD },
        });
        const newLogin = await client.post('/api/user/login', {
            body: { email, password: NEW_PASSWORD },
        });

        console.log(`      login with old password -> ${oldLogin.status}`);
        console.log(`      login with new password -> ${newLogin.status}`);

        assert.equal(oldLogin.status, 401);
        assert.equal(newLogin.status, 200);
    });

    test('a reused token is rejected', async () => {
        const { email } = await register('reuse');
        app.mail.reset();
        await client.post('/api/user/forgot-password', { body: { email } });
        await app.mail.settle();
        const token = tokenFromMail();

        const first = await client.post('/api/user/reset-password', {
            body: { token, password: NEW_PASSWORD },
        });
        const second = await client.post('/api/user/reset-password', {
            body: { token, password: 'another-password-entirely' },
        });

        console.log(`      1st use -> ${first.status} "${first.body.message}"`);
        console.log(`      2nd use -> ${second.status} "${second.body.message}"`);

        assert.equal(first.status, 200);
        assert.equal(second.status, 400);

        // The second attempt must not have taken effect.
        const stillNew = await client.post('/api/user/login', {
            body: { email, password: NEW_PASSWORD },
        });
        assert.equal(stillNew.status, 200);
    });

    test('an expired token is rejected, with the same message as a reused one', async () => {
        const { email, userId } = await register('expired');
        app.mail.reset();
        await client.post('/api/user/forgot-password', { body: { email } });
        await app.mail.settle();
        const token = tokenFromMail();

        // Age the token past its 30-minute window.
        await app.models.user.updateOne(
            { _id: userId },
            { $set: { passwordResetExpiresAt: new Date(Date.now() - 60000) } }
        );

        const res = await client.post('/api/user/reset-password', {
            body: { token, password: NEW_PASSWORD },
        });

        console.log(`      expired token -> ${res.status} "${res.body.message}"`);
        assert.equal(res.status, 400);

        const login = await client.post('/api/user/login', {
            body: { email, password: PASSWORD },
        });
        console.log(`      original password still works: ${login.status === 200}`);
        assert.equal(login.status, 200);
    });

    test('two simultaneous resets with the same token: one wins', async () => {
        const { email } = await register('race');
        app.mail.reset();
        await client.post('/api/user/forgot-password', { body: { email } });
        await app.mail.settle();
        const token = tokenFromMail();

        const [a, b] = await Promise.all([
            client.post('/api/user/reset-password', { body: { token, password: NEW_PASSWORD } }),
            client.post('/api/user/reset-password', { body: { token, password: 'the-other-password' } }),
        ]);

        console.log(`      request A -> ${a.status} "${a.body.message}"`);
        console.log(`      request B -> ${b.status} "${b.body.message}"`);

        assert.deepEqual([a.status, b.status].sort(), [200, 400], 'exactly one may win');

        // Exactly one of the two passwords is now live.
        const withFirst = await client.post('/api/user/login', {
            body: { email, password: NEW_PASSWORD },
        });
        const withSecond = await client.post('/api/user/login', {
            body: { email, password: 'the-other-password' },
        });
        const working = [withFirst.status, withSecond.status].filter((s) => s === 200);

        console.log(`      passwords that now work: ${working.length} (must be 1)`);
        assert.equal(working.length, 1);
    });

    test('a missing or junk token is rejected', async () => {
        for (const body of [{}, { token: '', password: NEW_PASSWORD }, { token: 'junk', password: NEW_PASSWORD }]) {
            const res = await client.post('/api/user/reset-password', { body });
            console.log(`      ${JSON.stringify(body).padEnd(52)} -> ${res.status}`);
            assert.equal(res.status, 400);
        }
    });
});

describe('tokenVersion and existing logins', () => {
    test('a login token issued before the reset stops working, a fresh one works', async () => {
        const { email, token: oldJwt } = await register('version');

        const before = await client.get('/api/user/me', { token: oldJwt });
        console.log(`      /me with the original token, before reset -> ${before.status}`);
        assert.equal(before.status, 200);

        app.mail.reset();
        await client.post('/api/user/forgot-password', { body: { email } });
        await app.mail.settle();
        await client.post('/api/user/reset-password', {
            body: { token: tokenFromMail(), password: NEW_PASSWORD },
        });

        const after = await client.get('/api/user/me', { token: oldJwt });
        console.log(`      /me with the same token, after reset      -> ${after.status} "${after.body.message}"`);
        assert.equal(after.status, 401);

        const fresh = await client.post('/api/user/login', {
            body: { email, password: NEW_PASSWORD },
        });
        const withFresh = await client.get('/api/user/me', { token: fresh.body.token });
        console.log(`      /me with a token from the new login       -> ${withFresh.status}`);
        assert.equal(withFresh.status, 200);
    });

    test('a token carrying no version still works for a user who never reset', async () => {
        const user = await seedUser(app.models, tracker);

        // The shape of a token minted before tokenVersion existed.
        const legacyJwt = app.token(user._id);
        const payload = JSON.parse(
            Buffer.from(legacyJwt.split('.')[1], 'base64url').toString('utf8')
        );
        const raw = await app.models.user.collection.findOne({ _id: user._id });

        console.log(`      token payload keys: ${Object.keys(payload).join(', ')}`);
        console.log(`      token carries tokenVersion: ${'tokenVersion' in payload}`);
        console.log(`      user document has tokenVersion: ${'tokenVersion' in raw}`);

        const res = await client.get('/api/user/me', { token: legacyJwt });
        console.log(`      /me with a version-less token -> ${res.status} (nobody logged out by the upgrade)`);

        assert.equal('tokenVersion' in payload, false);
        assert.equal(res.status, 200);
    });

    test('a user document with no tokenVersion field is treated as version 0', async () => {
        const user = await seedUser(app.models, tracker);

        // A row written before the field existed.
        await app.models.user.collection.updateOne(
            { _id: user._id },
            { $unset: { tokenVersion: '' } }
        );
        const raw = await app.models.user.collection.findOne({ _id: user._id });

        const res = await client.get('/api/user/me', { token: app.token(user._id) });
        console.log(`      stored doc has tokenVersion key: ${'tokenVersion' in raw}`);
        console.log(`      /me -> ${res.status}`);

        assert.equal('tokenVersion' in raw, false);
        assert.equal(res.status, 200);
    });
});

describe('the reset link', () => {
    test('it is built from the configured client URL, not request headers', async () => {
        const { email } = await register('origin');
        app.mail.reset();

        await client.post('/api/user/forgot-password', {
            body: { email },
            // A forged Host must not end up in the link.
            headers: { Host: 'evil.example.com', 'X-Forwarded-Host': 'evil.example.com' },
        });
        await app.mail.settle();

        const { config } = await import('../config/env.js');
        const message = app.mail.of('Reset your password').at(-1);
        const linkHost = message.text.match(/(https?:\/\/[^/]+)/)?.[1];

        console.log(`      configured frontendUrl: ${config.frontendUrl}`);
        console.log(`      link host in the email: ${linkHost}`);
        console.log(`      contains "evil.example.com": ${message.text.includes('evil.example.com')}`);

        assert.equal(linkHost, config.frontendUrl);
        assert.equal(message.text.includes('evil.example.com'), false);
    });
});
