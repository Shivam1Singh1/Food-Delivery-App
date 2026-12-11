import mongoose from 'mongoose';
import { ORDER_STATUSES, CANCELLED } from '../config/constants.js';

const orderItemSchema = new mongoose.Schema(
    {
        foodId: { type: mongoose.Schema.Types.ObjectId, ref: 'food', required: true },
        name: { type: String, required: true },
        price: { type: Number, required: true },
        image: { type: String },
        quantity: { type: Number, required: true, min: 1 },
    },
    { _id: false }
);

const addressSchema = new mongoose.Schema(
    {
        firstName: { type: String, required: true },
        lastName: { type: String, required: true },
        email: { type: String, required: true },
        street: { type: String, required: true },
        city: { type: String, required: true },
        state: { type: String, required: true },
        zipCode: { type: String, required: true },
        country: { type: String, required: true },
        phone: { type: String, required: true },
    },
    { _id: false }
);

const orderSchema = new mongoose.Schema(
    {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true, index: true },
        items: { type: [orderItemSchema], required: true },
        address: { type: addressSchema, required: true },

        // Every money field below is computed on the server, never trusted from the client.
        subtotal: { type: Number, required: true },
        deliveryFee: { type: Number, required: true },
        discount: { type: Number, default: 0 },
        amount: { type: Number, required: true },
        promoCode: { type: String, default: null },

        status: { type: String, enum: [...ORDER_STATUSES, CANCELLED], default: ORDER_STATUSES[0] },
        payment: { type: Boolean, default: false },
        stripeSessionId: { type: String, index: true },
        /*
         * Captured when the order is marked paid, because a refund needs the
         * payment intent rather than the checkout session. Orders paid before
         * this field existed are backfilled from stripeSessionId on demand.
         */
        stripePaymentIntentId: { type: String, index: true },

        /*
         * Which notification emails this order has already sent, by key.
         * Claimed with a conditional $addToSet, so a duplicate webhook, a
         * Stripe retry or a double click cannot send the same mail twice --
         * and released again if the send itself fails, so a later event can
         * still deliver it.
         */
        emailsSent: { type: [String], default: [] },

        cancelledBy: { type: String, enum: ['customer', 'admin', null], default: null },
        /** Set in the same write that cancels, so a promo is given back once. */
        promoRestored: { type: Boolean, default: false },

        refund: {
            /*
             * "pending" covers both a refund Stripe is still processing and one
             * whose outcome we never recorded. Only Stripe reporting
             * "succeeded" promotes it -- the customer is never told money is
             * back before that.
             */
            status: {
                type: String,
                enum: ['none', 'pending', 'succeeded', 'failed'],
                default: 'none',
            },
            stripeRefundId: { type: String, default: null },
            amount: { type: Number, default: 0 },
            attempts: { type: Number, default: 0 },
            lastError: { type: String, default: null },
            lastAttemptAt: { type: Date, default: null },
        },
    },
    { timestamps: true }
);

const orderModel = mongoose.models.order || mongoose.model('order', orderSchema);

export default orderModel;
