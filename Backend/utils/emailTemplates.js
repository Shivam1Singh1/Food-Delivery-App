/**
 * Email bodies.
 *
 * Every value that came from a person -- a customer's name, a dish name, a
 * promo code, a Stripe failure reason -- goes through escapeHtml before it
 * reaches the markup. A dish called `<script>` is a string, not a tag.
 */

const HTML_ESCAPES = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
};

export const escapeHtml = (value) =>
    String(value ?? '').replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);

const shell = (heading, bodyHtml) => `
<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1f2933">
  <h1 style="font-size:20px;margin:0 0 16px">${escapeHtml(heading)}</h1>
  ${bodyHtml}
  <p style="margin-top:28px;font-size:12px;color:#8a94a6">Tomato — food delivery</p>
</div>`;

const itemRows = (items = []) =>
    items
        .map(
            (item) => `
    <tr>
      <td style="padding:6px 0">${escapeHtml(item.name)} &times; ${Number(item.quantity) || 0}</td>
      <td style="padding:6px 0;text-align:right">&#8377;${Number(item.price) * (Number(item.quantity) || 0)}</td>
    </tr>`
        )
        .join('');

const orderSummary = (order) => `
  <table style="width:100%;border-collapse:collapse;font-size:14px">
    ${itemRows(order.items)}
    <tr><td colspan="2" style="border-top:1px solid #e4e7eb;padding-top:8px"></td></tr>
    <tr><td style="padding:4px 0">Subtotal</td><td style="padding:4px 0;text-align:right">&#8377;${order.subtotal}</td></tr>
    <tr><td style="padding:4px 0">Delivery</td><td style="padding:4px 0;text-align:right">&#8377;${order.deliveryFee}</td></tr>
    ${
        order.discount > 0
            ? `<tr><td style="padding:4px 0">Discount${
                  order.promoCode ? ` (${escapeHtml(order.promoCode)})` : ''
              }</td><td style="padding:4px 0;text-align:right">&minus;&#8377;${order.discount}</td></tr>`
            : ''
    }
    <tr><td style="padding:8px 0;font-weight:600">Total</td><td style="padding:8px 0;text-align:right;font-weight:600">&#8377;${order.amount}</td></tr>
  </table>`;

const reference = (order) => String(order._id).slice(-6).toUpperCase();

const plainItems = (items = []) =>
    items.map((item) => `- ${item.name} x ${item.quantity}`).join('\n');

/** @returns {{subject: string, html: string, text: string}} */
export const orderPaidEmail = (order) => ({
    subject: `Order #${reference(order)} confirmed`,
    html: shell(
        `Thanks, ${order.address.firstName}!`,
        `<p style="font-size:14px">We have your payment and your order is with the restaurant.</p>
         ${orderSummary(order)}`
    ),
    text: `Thanks, ${order.address.firstName}!\n\nOrder #${reference(order)} is confirmed.\n\n${plainItems(
        order.items
    )}\n\nTotal: Rs.${order.amount}`,
});

export const orderStatusEmail = (order) => ({
    subject: `Order #${reference(order)} is now "${order.status}"`,
    html: shell(
        `Order #${reference(order)}`,
        `<p style="font-size:14px">Your order status is now <strong>${escapeHtml(
            order.status
        )}</strong>.</p>`
    ),
    text: `Order #${reference(order)} is now "${order.status}".`,
});

export const orderCancelledEmail = (order) => ({
    subject: `Order #${reference(order)} cancelled`,
    html: shell(
        `Order #${reference(order)} cancelled`,
        `<p style="font-size:14px">${
            order.cancelledBy === 'admin'
                ? 'We had to cancel this order, and we are sorry for the trouble.'
                : 'Your cancellation is confirmed.'
        }</p>
         <p style="font-size:14px">We are refunding &#8377;${order.amount} to your original payment method. Banks usually take 5 to 10 days to show it.</p>`
    ),
    text: `Order #${reference(order)} has been cancelled. A refund of Rs.${order.amount} is on its way.`,
});

export const refundResultEmail = (order) => {
    const succeeded = order.refund?.status === 'succeeded';

    return {
        subject: succeeded
            ? `Refund sent for order #${reference(order)}`
            : `We are still working on your refund for order #${reference(order)}`,
        html: shell(
            succeeded ? 'Your refund is on its way' : 'Your refund needs another attempt',
            succeeded
                ? `<p style="font-size:14px">&#8377;${order.amount} has been refunded for order #${reference(
                      order
                  )}. Your bank may take a few days to show it.</p>`
                : `<p style="font-size:14px">We tried to refund &#8377;${order.amount} for order #${reference(
                      order
                  )} and it did not go through. We are on it, and you do not need to do anything.</p>`
        ),
        text: succeeded
            ? `Rs.${order.amount} has been refunded for order #${reference(order)}.`
            : `The refund for order #${reference(order)} did not go through yet. We are retrying it.`,
    };
};

export const passwordResetEmail = ({ name, resetUrl, minutes }) => ({
    subject: 'Reset your password',
    html: shell(
        `Hi ${name || 'there'}`,
        `<p style="font-size:14px">Use the link below to choose a new password. It works once and expires in ${minutes} minutes.</p>
         <p style="margin:20px 0"><a href="${escapeHtml(
             resetUrl
         )}" style="background:#ff6347;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;font-size:14px">Choose a new password</a></p>
         <p style="font-size:13px;color:#8a94a6">If you did not ask for this, you can ignore this email and nothing will change.</p>`
    ),
    text: `Reset your password using this link (valid once, for ${minutes} minutes):\n\n${resetUrl}\n\nIf you did not ask for this, ignore this email.`,
});
