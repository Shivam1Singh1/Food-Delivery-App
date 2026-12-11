import { createContext } from 'react';

/**
 * Kept in its own module so StoreContext.jsx exports only a component,
 * which is what Vite needs for fast refresh to work.
 */
export const StoreContext = createContext(null);
