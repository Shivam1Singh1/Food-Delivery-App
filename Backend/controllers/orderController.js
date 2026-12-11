import mongoose from 'mongoose';
import Stripe from 'stripe';
import orderModel from '../models/orderModel.js';
import userModel from '../models/userModel.js';
import foodModel from '../models/foodModel.js';
import promoModel from '../models/promoModel.js';
import { config } from '../config/env.js';
import {
    ORDER_STATUSES,
    CANCELLED,
    toMinorUnits,
    canTransition,
    isFinalStatus,
    MAX_PER_ITEM,
} from '../config/constants.js';
import { asyncHandler, ApiError } from '../utils/asyncHandler.js';

const stripe = new Stripe(config.stripeSecretKey);

const ADDRESS_FIELDS = [
    'firstName',
    'lastName',
    'email',
    'street',
    'city',
    'state',
    'zipCode',
    'country',
    'phone',
];

const validateAddress = (address) => {
    if (!address || typeof address !== 'object') {
        throw new ApiError(400, 'A delivery address is required');
    }
    const missing = ADDRESS_FIELDS.filter((field) => !String(address[field] ?? '').trim());
    if (missing.length) {
        throw new ApiError(400, `Missing address fields: ${missing.join(', ')}`);
    }
    return Object.fromEntries(
        ADDRESS_FIELDS.map((field) => [field, String(address[field]).trim()])
    );
};

/**
 * Builds the message for a checkout the customer has to act on.
 *
 * The two cases are different in kind: an out-of-stock dish is still in the
 * cart and can be named, so the customer decides what to do about it, while a
 * deleted dish has already been pruned and only its count is knowable.
 */
const blockedCheckoutMessage = (unavailableNames, removedCount) => {
    const parts = [];

    if (unavailableNames.length) {
        const isOne = unavailableNames.length === 1;
        parts.push(
            `${unavailableNames.join(', ')} ${isOne ? 'is' : 'are'} out of stock. ` +
                `Please remove ${isOne ? 'it' : 'them'} from your cart to continue.`
        );
    }

    if (removedCount) {
        const isOne = removedCount === 1;
        parts.push(
            `${removedCount} item${isOne ? '' : 's'} ${isOne ? 'is' : 'are'} no longer on the ` +
                `menu and ${isOne ? 'has' : 'have'} been removed from your cart.`
        );
    }

    return parts.join(' ');
};

/**
 * Builds the order lines from the cart stored on the user document and the
 * prices stored on the food documents. Nothing about money comes from the
 * request body, so a tampered client cannot change what it is charged.
 *
 * Nothing is dropped quietly. A dish that no longer exists is pruned from the
 * stored cart and counted; a dish that exists but is out of stock is left in
 * the cart and named, because only the customer can decide to drop it.
 */
const buildOrderLines = async (userId) => {
    const user = await userModel.findById(userId);
    if (!user) throw new ApiError(404, 'User not found');

    const cart = Object.entries(user.cartData ?? {}).filter(
        ([, quantity]) => Number(quantity) > 0
    );
    if (!cart.length) throw new ApiError(400, 'Your cart is empty');

    const foodIds = cart
        .map(([foodId]) => foodId)
        .filter((foodId) => mongoose.isValidObjectId(foodId));
    const foods = await foodModel.find({ _id: { $in: foodIds } });
    const foodById = new Map(foods.map((food) => [food._id.toString(), food]));

    const items = [];
    const unavailableNames = [];
    const vanishedIds = [];

    for (const [foodId, rawQuantity] of cart) {
        const food = foodById.get(foodId);

        // Deleted since it was added, or a key that was never a valid id.
        if (!food) {
            vanishedIds.push(foodId);
            continue;
        }
        if (food.isAvailable === false) {
            unavailableNames.push(food.name);
            continue;
        }

        const quantity = Math.floor(Number(rawQuantity));
        if (!Number.isInteger(quantity) || quantity < 1) continue;

        items.push({
            foodId: food._id,
            name: food.name,
            price: food.price,
            image: food.image,
            quantity,
        });
    }

    /*
     * Pruned before the throw below, and deliberately not rolled back: there is
     * nothing the customer could do about a dish that no longer exists, so the
     * next checkout must not trip over it again.
     */
    if (vanishedIds.length) {
        const pruned = { ...user.cartData };
        for (const foodId of vanishedIds) delete pruned[foodId];
        user.cartData = pruned;
        await user.save();
    }

    if (unavailableNames.length || vanishedIds.length) {
        throw new ApiError(409, blockedCheckoutMessage(unavailableNames, vanishedIds.length));
    }

    if (!items.length) {
        throw new ApiError(400, 'None of the items in your cart are available any more');
    }

    const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
    return { user, items, subtotal };
};

/** Re-validates a promo code server-side; a client-supplied discount is ignored. */
const resolveDiscount = async (code, subtotal) => {
    if (!code) return { discount: 0, promo: null };

    const promo = await promoModel.findOne({ code: String(code).toUpperCase().trim() });
    if (!promo) return { discount: 0, promo: null };

    const result = promo.evaluate(subtotal);
    if (!result.ok) return { discount: 0, promo: null };

    return { discount: result.discount, promo };
};

export const placeOrder = asyncHandler(async (req, res) => {
    const address = validateAddress(req.body.address);
    const { items, subtotal } = await buildOrderLines(req.user.id);
    const { discount, promo } = await resolveDiscount(req.body.promoCode, subtotal);

    const deliveryFee = config.deliveryFee;
    const amount = Math.max(subtotal + deliveryFee - discount, 0);

    const order = await orderModel.create({
        userId: req.user.id,
        items,
        address,
        subtotal,
        deliveryFee,
        discount,
        amount,
        promoCode: promo?.code ?? null,
        status: ORDER_STATUSES[0],
        payment: false,
    });

    const line_items = items.map((item) => ({
        price_data: {
            currency: config.currency,
            product_data: { name: item.name },
            unit_amount: toMinorUnits(item.price),
        },
        quantity: item.quantity,
    }));

    line_items.push({
        price_data: {
            currency: config.currency,
            product_data: { name: 'Delivery Charges' },
            unit_amount: toMinorUnits(deliveryFee),
        },
        quantity: 1,
    });

    // Checkout line items cannot be negative, so a discount becomes a one-off coupon.
    let discounts;
    if (discount > 0) {
        const coupon = await stripe.coupons.create({
            amount_off: toMinorUnits(discount),
            currency: config.currency,
            duration: 'once',
            name: promo ? `Promo ${promo.code}` : 'Discount',
        });
        discounts = [{ coupon: coupon.id }];
    }

    const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        line_items,
        ...(discounts ? { discounts } : {}),
        client_reference_id: order._id.toString(),
        metadata: { orderId: order._id.toString(), userId: req.user.id.toString() },
        success_url: `${config.frontendUrl}/verify?orderId=${order._id}`,
        cancel_url: `${config.frontendUrl}/verify?orderId=${order._id}&cancelled=true`,
    });

    order.stripeSessionId = session.id;
    await order.save();

    // The cart is deliberately left intact: it is cleared once payment succeeds,
    // so abandoning checkout does not lose the basket.
    res.json({ success: true, session_url: session.url, orderId: order._id });
});

/**
 * Marks an order paid exactly once, clearing the cart and counting promo usage.
 *
 * /verify and the webhook can both settle the same order at the same moment.
 * The claim is therefore a single conditional write: whoever flips payment
 * from false to true owns the side effects. A read-then-save guard would let
 * both callers through and double-count the promo.
 *
 * @returns {{order: object|null, changed: boolean}} changed is true only for
 *          the caller whose write actually claimed the order.
 */
const markOrderPaid = async (orderId) => {
    const claimed = await orderModel.findOneAndUpdate(
        { _id: orderId, payment: false },
        { payment: true, status: ORDER_STATUSES[1] },
        { returnDocument: 'after' }
    );

    // Already paid, or no such order: the side effects ran in whichever call
    // claimed it, so they must not run again here.
    if (!claimed) {
        return { order: await orderModel.findById(orderId), changed: false };
    }

    await userModel.findByIdAndUpdate(claimed.userId, { cartData: {} });

    if (claimed.promoCode) {
        await promoModel.updateOne({ code: claimed.promoCode }, { $inc: { usedCount: 1 } });
    }

    return { order: claimed, changed: true };
};

/**
 * Called when Stripe redirects the customer back. The payment state is read
 * from Stripe itself rather than from the query string, so hitting this URL
 * by hand cannot mark an unpaid order as paid.
 */
export const verifyOrder = asyncHandler(async (req, res) => {
    const { orderId } = req.body;

    if (!mongoose.isValidObjectId(orderId)) throw new ApiError(400, 'Invalid order id');

    const order = await orderModel.findById(orderId);
    if (!order) throw new ApiError(404, 'Order not found');
    if (order.userId.toString() !== req.user.id) {
        throw new ApiError(403, 'That order belongs to another account');
    }

    if (order.payment) {
        return res.json({ success: true, paid: true, message: 'Paid', data: order });
    }
    if (!order.stripeSessionId) {
        throw new ApiError(409, 'That order has no payment session');
    }

    const session = await stripe.checkout.sessions.retrieve(order.stripeSessionId);

    if (session.payment_status === 'paid') {
        // The order document may have been settled by the webhook between the
        // read above and this call, so the fresh copy is what gets returned.
        const { order: settled } = await markOrderPaid(order._id);
        return res.json({ success: true, paid: true, message: 'Paid', data: settled ?? order });
    }

    if (session.status === 'expired') {
        // payment:false in the filter: a payment that landed a moment ago must
        // not be cancelled by this branch.
        const cancelled = await orderModel.findOneAndUpdate(
            { _id: order._id, payment: false },
            { status: CANCELLED },
            { returnDocument: 'after' }
        );

        return res.json({
            success: true,
            paid: false,
            message: 'Payment was not completed',
            data: cancelled ?? (await orderModel.findById(order._id)),
        });
    }

    res.json({
        success: true,
        paid: false,
        message: 'Payment was not completed',
        data: order,
    });
});

/**
 * Stripe webhook. This is the authoritative path: it still settles the order
 * when the customer closes the tab before being redirected back.
 * Mounted with a raw body parser so the signature can be verified.
 */
export const stripeWebhook = asyncHandler(async (req, res) => {
    if (!config.stripeWebhookSecret) {
        throw new ApiError(503, 'Stripe webhook secret is not configured');
    }

    let event;
    try {
        event = stripe.webhooks.constructEvent(
            req.body,
            req.headers['stripe-signature'],
            config.stripeWebhookSecret
        );
    } catch (error) {
        // A bad signature is a client error, not a server fault.
        return res.status(400).json({ success: false, message: `Webhook error: ${error.message}` });
    }

    // Both branches read the id the same way: metadata is what placeOrder sets,
    // client_reference_id is the fallback for an event that somehow lacks it.
    const orderIdOf = (session) => session.metadata?.orderId ?? session.client_reference_id;

    if (event.type === 'checkout.session.completed') {
        const orderId = orderIdOf(event.data.object);

        if (mongoose.isValidObjectId(orderId)) {
            // markOrderPaid is the only claim: no findById-then-write window.
            await markOrderPaid(orderId);
        }
    }

    if (event.type === 'checkout.session.expired') {
        const orderId = orderIdOf(event.data.object);

        if (mongoose.isValidObjectId(orderId)) {
            // An abandoned checkout is cancelled, never a paid one: a late or
            // replayed expiry event must leave a settled order untouched.
            await orderModel.updateOne(
                { _id: orderId, payment: false },
                { status: CANCELLED }
            );
        }
    }

    res.json({ received: true });
});

/**
 * Puts a past order's items back in the cart, at today's prices.
 *
 * The cart holds ids and quantities only, so "current prices" needs no work
 * here -- checkout prices from the food documents. Items that cannot be
 * reordered are reported rather than dropped, and unlike checkout they *can*
 * be named, because the order keeps its own snapshot of what was bought.
 */
export const reorder = asyncHandler(async (req, res) => {
    const { orderId } = req.body;

    if (!mongoose.isValidObjectId(orderId)) throw new ApiError(400, 'Invalid order id');

    const order = await orderModel.findById(orderId);
    if (!order) throw new ApiError(404, 'Order not found');
    if (order.userId.toString() !== req.user.id) {
        throw new ApiError(403, 'That order belongs to another account');
    }

    const user = await userModel.findById(req.user.id);
    if (!user) throw new ApiError(404, 'User not found');

    const foods = await foodModel.find({
        _id: { $in: order.items.map((item) => item.foodId) },
    });
    const foodById = new Map(foods.map((food) => [food._id.toString(), food]));

    // Added to whatever is already there, never replacing it.
    const cartData = { ...user.cartData };
    const added = [];
    const skipped = [];
    const capped = [];

    for (const item of order.items) {
        const food = foodById.get(item.foodId.toString());

        if (!food) {
            skipped.push({ name: item.name, reason: 'removed' });
            continue;
        }
        if (food.isAvailable === false) {
            skipped.push({ name: food.name, reason: 'unavailable' });
            continue;
        }

        const foodId = food._id.toString();
        const already = cartData[foodId] ?? 0;
        const wanted = already + item.quantity;
        const next = Math.min(wanted, MAX_PER_ITEM);

        cartData[foodId] = next;

        if (next > already) {
            added.push({ name: food.name, quantity: next - already, price: food.price });
        }
        if (wanted > MAX_PER_ITEM) {
            capped.push({ name: food.name, requested: wanted, limit: MAX_PER_ITEM });
        }
    }

    user.cartData = cartData;
    await user.save();

    res.json({ success: true, cartData, added, skipped, capped });
});

export const userOrders = asyncHandler(async (req, res) => {
    const orders = await orderModel.find({ userId: req.user.id }).sort({ createdAt: -1 });
    res.json({ success: true, data: orders });
});

export const listOrders = asyncHandler(async (req, res) => {
    // Unpaid orders are checkout attempts, not business the kitchen should see.
    const orders = await orderModel.find({ payment: true }).sort({ createdAt: -1 });
    res.json({ success: true, data: orders });
});

export const updateStatus = asyncHandler(async (req, res) => {
    const { orderId, status } = req.body;

    if (!mongoose.isValidObjectId(orderId)) throw new ApiError(400, 'Invalid order id');
    if (![...ORDER_STATUSES, CANCELLED].includes(status)) {
        // CANCELLED is accepted too, so it belongs in the message.
        throw new ApiError(
            400,
            `Status must be one of: ${[...ORDER_STATUSES, CANCELLED].join(', ')}`
        );
    }

    const current = await orderModel.findById(orderId);
    if (!current) throw new ApiError(404, 'Order not found');

    // An unpaid order is an abandoned checkout attempt, not kitchen work.
    if (!current.payment) {
        throw new ApiError(409, 'That order has not been paid for yet');
    }
    if (!canTransition(current.status, status)) {
        throw new ApiError(
            409,
            isFinalStatus(current.status)
                ? `This order is already "${current.status}" and cannot be changed`
                : `An order cannot move from "${current.status}" to "${status}"`
        );
    }

    /*
     * Filtered on the status the transition was validated against. Two admins
     * acting at once therefore cannot both apply a move from the same starting
     * point -- the second write matches nothing and is reported as a conflict.
     */
    const order = await orderModel.findOneAndUpdate(
        { _id: orderId, status: current.status, payment: true },
        { status },
        { returnDocument: 'after' }
    );

    if (!order) {
        const latest = await orderModel.findById(orderId);
        throw new ApiError(
            409,
            `This order just moved to "${latest?.status}" elsewhere. Reload and try again.`
        );
    }

    res.json({ success: true, message: 'Status updated', data: order });
});

/** Totals for the admin dashboard. */
export const orderStats = asyncHandler(async (req, res) => {
    const [stats] = await orderModel.aggregate([
        { $match: { payment: true } },
        {
            $group: {
                _id: null,
                revenue: { $sum: '$amount' },
                orders: { $sum: 1 },
            },
        },
    ]);

    const pending = await orderModel.countDocuments({
        payment: true,
        status: { $in: [ORDER_STATUSES[0], ORDER_STATUSES[1], ORDER_STATUSES[2]] },
    });
    const dishes = await foodModel.countDocuments();

    res.json({
        success: true,
        data: {
            revenue: stats?.revenue ?? 0,
            orders: stats?.orders ?? 0,
            pending,
            dishes,
        },
    });
});
