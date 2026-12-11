/**
 * Kept in its own module so AddressBook.jsx exports only a component, which is
 * what Vite needs for fast refresh to work -- the same split as storeContext.js.
 */
export const EMPTY_ADDRESS = {
    firstName: '',
    lastName: '',
    email: '',
    street: '',
    city: '',
    state: '',
    zipCode: '',
    country: '',
    phone: '',
};
