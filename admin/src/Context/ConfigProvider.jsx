import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api/client';
import { ConfigContext } from './configContext';

/*
 * Categories and order statuses come from GET /api/config, so the panel and
 * the API cannot drift apart. The values below are a fallback for a failed
 * config request only -- they keep the forms usable during an outage rather
 * than rendering empty dropdowns. The server remains the source of truth and
 * rejects anything it does not recognise.
 */
const FALLBACK = {
    deliveryFee: 120,
    currency: 'inr',
    categories: [
        'Salad',
        'Rolls',
        'Deserts',
        'Sandwich',
        'Cake',
        'Pure Veg',
        'Pasta',
        'Noodles',
    ],
    orderStatuses: ['Order Placed', 'Food Processing', 'Out for delivery', 'Delivered'],
    statusTransitions: null,
};

const CANCELLED = 'Cancelled';

const ConfigProvider = ({ children }) => {
    const [config, setConfig] = useState(FALLBACK);

    useEffect(() => {
        let cancelled = false;

        (async () => {
            try {
                const { data } = await api.get('/api/config');
                if (cancelled || !data.data) return;
                // Spread over the fallback so a partial payload cannot blank a list.
                setConfig((current) => ({ ...current, ...data.data }));
            } catch {
                // Falls back to the defaults above; not worth a toast.
            }
        })();

        return () => {
            cancelled = true;
        };
    }, []);

    /**
     * The statuses an order may legally move to. Served by the API; the local
     * branch mirrors the same rule (forward only, Cancelled from any live
     * order) for the fallback case.
     */
    const nextStatuses = useCallback(
        (current) => {
            const fromServer = config.statusTransitions?.[current];
            if (Array.isArray(fromServer)) return fromServer;

            const index = config.orderStatuses.indexOf(current);
            const isFinal =
                current === CANCELLED || index === config.orderStatuses.length - 1;
            if (index === -1 || isFinal) return [];

            return [...config.orderStatuses.slice(index + 1), CANCELLED];
        },
        [config.statusTransitions, config.orderStatuses]
    );

    const value = useMemo(
        () => ({
            ...config,
            // Every status an order can hold, which is what a filter needs.
            allStatuses: [...config.orderStatuses, CANCELLED],
            nextStatuses,
        }),
        [config, nextStatuses]
    );

    return <ConfigContext.Provider value={value}>{children}</ConfigContext.Provider>;
};

export default ConfigProvider;
