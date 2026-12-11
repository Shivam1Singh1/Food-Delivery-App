import orderModel from '../models/orderModel.js';
import { sendMail } from './mailer.js';
import {
    orderPaidEmail,
    orderStatusEmail,
    orderCancelledEmail,
    refundResultEmail,
} from './emailTemplates.js';

/**
 * One notification per event per order, sent off the request path.
 *
 * Duplicate webhooks, Stripe retries and double clicks all converge here, so
 * the guard is a conditional write rather than a promise made by each call
 * site: whoever adds the key to emailsSent owns the send.
 */

/** Keys are stable strings, so a replayed event computes the same one. */
export const EMAIL_KEYS = {
    paid: 'paid',
    cancelled: 'cancelled',
    status: (status) => `status:${status}`,
    refund: (refundStatus) => `refund:${refundStatus}`,
};

const claimEmail = async (orderId, key) => {
    const result = await orderModel.updateOne(
        { _id: orderId, emailsSent: { $ne: key } },
        { $addToSet: { emailsSent: key } }
    );
    return result.modifiedCount === 1;
};

/**
 * Hands the key back after a failed send, so the next event for this order --
 * a webhook retry, a status change, an admin action -- can try again rather
 * than finding the send already marked done.
 */
const releaseEmail = async (orderId, key) => {
    await orderModel.updateOne({ _id: orderId }, { $pull: { emailsSent: key } });
};

const BUILDERS = {
    paid: orderPaidEmail,
    cancelled: orderCancelledEmail,
    status: orderStatusEmail,
    refund: refundResultEmail,
};

/**
 * Queues an order email. Returns immediately and never throws.
 *
 * Deliberately not awaited by callers: a slow or broken SMTP server must not
 * delay a checkout, a status change or a Stripe webhook, and must never be the
 * reason one of them fails.
 *
 * @param {object} order a hydrated order document
 * @param {'paid'|'cancelled'|'status'|'refund'} kind
 * @param {string} key from EMAIL_KEYS
 */
export const queueOrderEmail = (order, kind, key) => {
    const to = order?.address?.email;
    if (!to) return;

    setImmediate(async () => {
        try {
            // Lost the race, or this event already sent: nothing to do.
            if (!(await claimEmail(order._id, key))) return;

            const { subject, html, text } = BUILDERS[kind](order);
            await sendMail({ to, subject, html, text, key: `${kind} (order ${order._id})` });
        } catch (error) {
            // The order id and the key, so a failure can be traced to the
            // exact notification -- and no message content.
            console.error(
                `Order email failed: order=${order._id} key=${key}: ${error.message}`
            );
            await releaseEmail(order._id, key).catch((releaseError) => {
                console.error(
                    `Could not release email claim: order=${order._id} key=${key}: ${releaseError.message}`
                );
            });
        }
    });
};
