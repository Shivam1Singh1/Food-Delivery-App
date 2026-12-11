import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import {
    api,
    errorMessage,
    setUnauthorizedHandler,
    TOKEN_KEY,
} from '../api/client';
import { StoreContext } from './storeContext';

const GUEST_CART_KEY = 'guestCart';
const THEME_KEY = 'theme';

/*
 * Fallbacks for a failed /api/config request only. The server owns these
 * lists; keeping a copy here means an outage degrades the category strip and
 * the status timeline instead of blanking them.
 */
const FALLBACK_CATEGORIES = [
    'Salad',
    'Rolls',
    'Deserts',
    'Sandwich',
    'Cake',
    'Pure Veg',
    'Pasta',
    'Noodles',
];

const FALLBACK_ORDER_STATUSES = [
    'Order Placed',
    'Food Processing',
    'Out for delivery',
    'Delivered',
];

const readGuestCart = () => {
    try {
        const stored = JSON.parse(localStorage.getItem(GUEST_CART_KEY) ?? '{}');
        return stored && typeof stored === 'object' ? stored : {};
    } catch {
        return {};
    }
};

const readTheme = () => {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};

const StoreContextProvider = ({ children }) => {
    const [foodList, setFoodList] = useState([]);
    const [foodLoading, setFoodLoading] = useState(true);
    const [cartItems, setCartItems] = useState(readGuestCart);
    const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) ?? '');
    const [user, setUser] = useState(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [appliedPromo, setAppliedPromo] = useState(null);
    const [deliveryFee, setDeliveryFee] = useState(120);
    const [categories, setCategories] = useState(FALLBACK_CATEGORIES);
    const [orderStatuses, setOrderStatuses] = useState(FALLBACK_ORDER_STATUSES);
    const [theme, setTheme] = useState(readTheme);

    // Guards the one-time guest-cart merge so re-renders cannot repeat it.
    const mergedRef = useRef(false);

    /* ---------------- theme ---------------- */
    useEffect(() => {
        document.documentElement.dataset.theme = theme;
        localStorage.setItem(THEME_KEY, theme);
    }, [theme]);

    const toggleTheme = useCallback(() => {
        setTheme((current) => (current === 'dark' ? 'light' : 'dark'));
    }, []);

    /* ---------------- session ---------------- */
    const logout = useCallback(
        ({ notify = true } = {}) => {
            localStorage.removeItem(TOKEN_KEY);
            setToken('');
            setUser(null);
            setCartItems({});
            setAppliedPromo(null);
            mergedRef.current = false;
            if (notify) toast.success('Logged out');
        },
        []
    );

    // An expired or revoked token should drop the session rather than leaving
    // the UI in a half-logged-in state.
    useEffect(() => {
        setUnauthorizedHandler(() => {
            logout({ notify: false });
            toast.error('Your session expired, please log in again');
        });
    }, [logout]);

    useEffect(() => {
        if (token) {
            localStorage.setItem(TOKEN_KEY, token);
        } else {
            localStorage.removeItem(TOKEN_KEY);
        }
    }, [token]);

    // A guest cart only needs persisting while there is no account to hold it.
    useEffect(() => {
        if (!token) {
            localStorage.setItem(GUEST_CART_KEY, JSON.stringify(cartItems));
        }
    }, [cartItems, token]);

    /* ---------------- data loading ---------------- */
    const fetchFoodList = useCallback(async () => {
        try {
            const { data } = await api.get('/api/food/list');
            setFoodList(data.data ?? []);
        } catch (error) {
            toast.error(errorMessage(error, 'Could not load the menu'));
        } finally {
            setFoodLoading(false);
        }
    }, []);

    const fetchConfig = useCallback(async () => {
        try {
            const { data } = await api.get('/api/config');
            if (typeof data.data?.deliveryFee === 'number') {
                setDeliveryFee(data.data.deliveryFee);
            }
            // Guarded on a non-empty array so a malformed payload cannot blank
            // the category strip or the order timeline.
            if (data.data?.categories?.length) {
                setCategories(data.data.categories);
            }
            if (data.data?.orderStatuses?.length) {
                setOrderStatuses(data.data.orderStatuses);
            }
        } catch {
            // Falls back to the defaults above; not worth interrupting the user.
        }
    }, []);

    useEffect(() => {
        // Loads the menu on mount. Both helpers await before touching state,
        // so this is a one-shot fetch rather than a cascading render.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        fetchFoodList();
        fetchConfig();
    }, [fetchFoodList, fetchConfig]);

    /**
     * On login, pushes any guest cart up to the account and adopts the merged
     * result. On a later page load it simply reads the stored cart back, which
     * is what the previous version never did.
     */
    useEffect(() => {
        if (!token) return;

        let cancelled = false;

        (async () => {
            try {
                const guestCart = readGuestCart();
                const hasGuestItems = Object.keys(guestCart).length > 0;

                const { data } =
                    hasGuestItems && !mergedRef.current
                        ? await api.post('/api/cart/merge', { cartData: guestCart })
                        : await api.post('/api/cart/get', {});

                if (cancelled) return;

                mergedRef.current = true;
                localStorage.removeItem(GUEST_CART_KEY);
                setCartItems(data.cartData ?? {});

                // The merge skips dishes that went out of stock or off the menu
                // while the guest cart sat in localStorage. Say so rather than
                // letting them vanish silently.
                if (data.skipped?.length) {
                    const named = data.skipped.filter((entry) => entry.name).map((e) => e.name);
                    const unnamed = data.skipped.length - named.length;
                    const details = [
                        named.length ? named.join(', ') : null,
                        unnamed ? `${unnamed} item${unnamed === 1 ? '' : 's'}` : null,
                    ]
                        .filter(Boolean)
                        .join(' and ');
                    toast.error(`${details} could not be added to your cart`);
                }

                const profile = await api.get('/api/user/me');
                if (!cancelled) setUser(profile.data.user ?? null);
            } catch (error) {
                if (!cancelled && error.response?.status !== 401) {
                    toast.error(errorMessage(error, 'Could not load your cart'));
                }
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [token]);

    /* ---------------- cart ---------------- */
    const addToCart = useCallback(
        async (itemId) => {
            const previous = cartItems;
            setCartItems((current) => ({ ...current, [itemId]: (current[itemId] ?? 0) + 1 }));

            if (!token) return;
            try {
                const { data } = await api.post('/api/cart/add', { itemId });
                setCartItems(data.cartData);
            } catch (error) {
                setCartItems(previous); // Roll the optimistic update back.
                toast.error(errorMessage(error, 'Could not add that item'));
            }
        },
        [cartItems, token]
    );

    const removeFromCart = useCallback(
        async (itemId) => {
            const previous = cartItems;
            setCartItems((current) => {
                const next = { ...current };
                if (next[itemId] > 1) next[itemId] -= 1;
                else delete next[itemId];
                return next;
            });

            if (!token) return;
            try {
                const { data } = await api.post('/api/cart/remove', { itemId });
                setCartItems(data.cartData);
            } catch (error) {
                setCartItems(previous);
                toast.error(errorMessage(error, 'Could not update your cart'));
            }
        },
        [cartItems, token]
    );

    /**
     * Re-reads the stored cart. Needed after a blocked checkout, because the
     * server prunes dishes that no longer exist as part of rejecting it.
     */
    const refreshCart = useCallback(async () => {
        if (!token) return;
        try {
            const { data } = await api.post('/api/cart/get', {});
            setCartItems(data.cartData ?? {});
        } catch {
            // Leaves the current view in place; the next load will correct it.
        }
    }, [token]);

    /** Puts a past order back in the cart at today's prices. */
    const reorder = useCallback(async (orderId) => {
        try {
            const { data } = await api.post('/api/order/reorder', { orderId });
            setCartItems(data.cartData ?? {});

            const addedCount = data.added?.length ?? 0;
            if (addedCount) {
                toast.success(
                    `${addedCount} item${addedCount === 1 ? '' : 's'} added to your cart`
                );
            }

            for (const entry of data.capped ?? []) {
                toast(`${entry.name} is capped at ${entry.limit} per order`, { icon: '⚠️' });
            }

            if (data.skipped?.length) {
                const outOfStock = data.skipped
                    .filter((entry) => entry.reason === 'unavailable')
                    .map((entry) => entry.name);
                const gone = data.skipped
                    .filter((entry) => entry.reason === 'removed')
                    .map((entry) => entry.name);

                if (outOfStock.length) toast.error(`Out of stock: ${outOfStock.join(', ')}`);
                if (gone.length) toast.error(`No longer on the menu: ${gone.join(', ')}`);
            }

            if (!addedCount && data.skipped?.length) return false;
            return true;
        } catch (error) {
            toast.error(errorMessage(error, 'Could not reorder that order'));
            return false;
        }
    }, []);

    const clearCart = useCallback(async () => {
        setCartItems({});
        setAppliedPromo(null);
        if (!token) return;
        try {
            await api.post('/api/cart/clear', {});
        } catch {
            // The server clears the cart on payment anyway.
        }
    }, [token]);

    /* ---------------- derived cart totals ---------------- */
    const foodById = useMemo(
        () => new Map(foodList.map((food) => [food._id, food])),
        [foodList]
    );

    const cartEntries = useMemo(
        () =>
            Object.entries(cartItems)
                .filter(([, quantity]) => quantity > 0)
                .map(([foodId, quantity]) => ({ food: foodById.get(foodId), quantity }))
                .filter((entry) => Boolean(entry.food)),
        [cartItems, foodById]
    );

    const subtotal = useMemo(
        () =>
            cartEntries.reduce((sum, { food, quantity }) => sum + food.price * quantity, 0),
        [cartEntries]
    );

    const cartCount = useMemo(
        () => cartEntries.reduce((sum, { quantity }) => sum + quantity, 0),
        [cartEntries]
    );

    /*
     * Derived, not synchronised: an empty cart yields a zero discount on its
     * own, so no effect is needed to clear the promo when the cart drains.
     */
    const discount = useMemo(() => {
        if (!appliedPromo || subtotal === 0) return 0;
        return Math.min(appliedPromo.discount, subtotal);
    }, [appliedPromo, subtotal]);

    const appliedDeliveryFee = cartCount > 0 ? deliveryFee : 0;

    /**
     * The one place the order total is computed on the client. It is display
     * only: the server recomputes it from its own prices when the order is
     * placed, which is what stopped the old double-charged delivery fee.
     */
    const total = Math.max(subtotal + appliedDeliveryFee - discount, 0);

    /* ---------------- promo codes ---------------- */
    const applyPromo = useCallback(
        async (code) => {
            if (!code?.trim()) {
                toast.error('Enter a promo code first');
                return false;
            }
            try {
                const { data } = await api.post('/api/promo/validate', {
                    code: code.trim(),
                    subtotal,
                });
                setAppliedPromo(data.data);
                toast.success(data.message ?? 'Promo applied');
                return true;
            } catch (error) {
                setAppliedPromo(null);
                toast.error(errorMessage(error, 'That promo code is not valid'));
                return false;
            }
        },
        [subtotal]
    );

    const removePromo = useCallback(() => {
        setAppliedPromo(null);
        toast.success('Promo code removed');
    }, []);

    /* ---------------- ratings ---------------- */
    const rateFood = useCallback(async (foodId, value) => {
        try {
            const { data } = await api.post('/api/food/rate', { id: foodId, value });
            setFoodList((current) =>
                current.map((food) =>
                    food._id === foodId
                        ? {
                              ...food,
                              ratingAverage: data.data.ratingAverage,
                              ratingCount: data.data.ratingCount,
                          }
                        : food
                )
            );
            toast.success(data.message ?? 'Thanks for rating');
        } catch (error) {
            toast.error(errorMessage(error, 'Could not save your rating'));
        }
    }, []);

    const contextValue = useMemo(
        () => ({
            // data
            food_list: foodList,
            foodLoading,
            refreshFoodList: fetchFoodList,

            // server-owned enums
            categories,
            orderStatuses,

            // cart
            cartItems,
            cartEntries,
            cartCount,
            addToCart,
            removeFromCart,
            clearCart,
            refreshCart,
            reorder,
            subtotal,
            deliveryFee: appliedDeliveryFee,
            discount,
            total,
            getTotalCartAmount: () => subtotal,

            // promo
            appliedPromo,
            applyPromo,
            removePromo,

            // session
            token,
            setToken,
            user,
            setUser,
            logout,

            // ui
            searchQuery,
            setSearchQuery,
            theme,
            toggleTheme,

            // ratings
            rateFood,
        }),
        [
            foodList,
            foodLoading,
            fetchFoodList,
            categories,
            orderStatuses,
            cartItems,
            cartEntries,
            cartCount,
            addToCart,
            removeFromCart,
            clearCart,
            refreshCart,
            reorder,
            subtotal,
            appliedDeliveryFee,
            discount,
            total,
            appliedPromo,
            applyPromo,
            removePromo,
            token,
            user,
            logout,
            searchQuery,
            theme,
            toggleTheme,
            rateFood,
        ]
    );

    return <StoreContext.Provider value={contextValue}>{children}</StoreContext.Provider>;
};

export default StoreContextProvider;
