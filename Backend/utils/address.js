import { ApiError } from './asyncHandler.js';

/**
 * The delivery address shape, in one place: order placement and the saved
 * address endpoints validate identically, so a saved address can never be
 * accepted in a form that checkout would reject.
 */
export const ADDRESS_FIELDS = [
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

/**
 * @returns {object} only the known fields, trimmed -- so a label, an _id or
 *          anything else a caller sends along is dropped rather than stored.
 */
export const validateAddress = (address) => {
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
