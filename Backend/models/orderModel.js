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
    },
    { timestamps: true }
);

const orderModel = mongoose.models.order || mongoose.model('order', orderSchema);

export default orderModel;
