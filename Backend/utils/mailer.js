import nodemailer from 'nodemailer';
import { config } from '../config/env.js';

/**
 * SMTP is optional. With no host configured the app still boots and every send
 * becomes a no-op, so a development or test environment needs no mail server.
 */
export const isMailEnabled = () => Boolean(config.smtp.host);

/*
 * Timeouts matter more here than anywhere else: a hanging SMTP connection
 * would otherwise keep a queued send alive indefinitely, and in an unlucky
 * deployment hold a socket per order.
 */
const CONNECTION_TIMEOUT_MS = 10000;
const GREETING_TIMEOUT_MS = 10000;
const SOCKET_TIMEOUT_MS = 20000;

// Created on first use, not at import, so configuration is read late and a
// test can replace nodemailer's factory before anything is built.
let transport = null;
let warnedAboutMissingSmtp = false;

const getTransport = () => {
    if (transport) return transport;

    transport = nodemailer.createTransport({
        host: config.smtp.host,
        port: config.smtp.port,
        secure: config.smtp.secure,
        ...(config.smtp.user
            ? { auth: { user: config.smtp.user, pass: config.smtp.pass } }
            : {}),
        connectionTimeout: CONNECTION_TIMEOUT_MS,
        greetingTimeout: GREETING_TIMEOUT_MS,
        socketTimeout: SOCKET_TIMEOUT_MS,
    });

    return transport;
};

/**
 * Sends one message.
 *
 * Nothing about the body is ever logged. A password reset link is a credential,
 * and a log line is the wrong place for one -- so only the template key is
 * recorded, never the recipient, the subject body or the message itself.
 *
 * @param {{to: string, subject: string, html: string, text: string, key: string}} message
 * @returns {Promise<{skipped: boolean}>}
 */
export const sendMail = async ({ to, subject, html, text, key }) => {
    if (!isMailEnabled()) {
        if (!warnedAboutMissingSmtp) {
            console.warn('SMTP is not configured (SMTP_HOST is empty), so emails are disabled.');
            warnedAboutMissingSmtp = true;
        }
        return { skipped: true };
    }

    await getTransport().sendMail({
        from: config.mailFrom || config.smtp.user,
        to,
        subject,
        html,
        text,
    });

    console.log(`Mail sent: ${key}`);
    return { skipped: false };
};
