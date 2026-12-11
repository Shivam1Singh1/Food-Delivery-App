/** Order lifecycle. The admin dropdown and the customer timeline both read this. */
export const ORDER_STATUSES = [
    'Order Placed',
    'Food Processing',
    'Out for delivery',
    'Delivered',
];

export const CANCELLED = 'Cancelled';

/**
 * Delivery moves forward only. Skipping a step is allowed -- a small kitchen
 * may go straight from "Order Placed" to "Out for delivery" -- but moving back
 * is not. Delivered and Cancelled are terminal.
 */
export const FINAL_STATUSES = [ORDER_STATUSES[ORDER_STATUSES.length - 1], CANCELLED];

export const isFinalStatus = (status) => FINAL_STATUSES.includes(status);

/** The statuses an order currently in `current` may legally move to. */
export const nextStatuses = (current) => {
    if (isFinalStatus(current)) return [];
    const index = ORDER_STATUSES.indexOf(current);
    if (index === -1) return [];
    return [...ORDER_STATUSES.slice(index + 1), CANCELLED];
};

export const canTransition = (from, to) => nextStatuses(from).includes(to);

/** Served by /api/config so the clients offer only the moves the API accepts. */
export const STATUS_TRANSITIONS = Object.fromEntries(
    [...ORDER_STATUSES, CANCELLED].map((status) => [status, nextStatuses(status)])
);

export const FOOD_CATEGORIES = [
    'Salad',
    'Rolls',
    'Deserts',
    'Sandwich',
    'Cake',
    'Pure Veg',
    'Pasta',
    'Noodles',
];

/** Per-line cart cap. Shared by the cart endpoints and reorder. */
export const MAX_PER_ITEM = 50;

/** Stripe expects the smallest currency unit (paise for INR). */
export const toMinorUnits = (amount) => Math.round(amount * 100);
