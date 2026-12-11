import { useContext } from 'react';
import { StoreContext } from '../Context/storeContext';

/** Reads the store, failing loudly if a component is used outside the provider. */
export const useStore = () => {
    const store = useContext(StoreContext);
    if (!store) {
        throw new Error('useStore must be used inside a StoreContextProvider');
    }
    return store;
};

export default useStore;
