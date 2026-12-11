import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import './MyOrders.css';
import { api, errorMessage } from '../../api/client';
import { assets } from '../../assets/assets';
import OrderTimeline from '../../Components/OrderTimeline/OrderTimeline';
import { RowSkeleton } from '../../Components/Skeleton/Skeleton';
import useStore from '../../hooks/useStore';

const formatDate = (value) =>
    new Date(value).toLocaleString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });

/** How often the list re-reads itself while the tab is visible. */
const POLL_MS = 15000;

const FINAL_STATUSES = ['Delivered', 'Cancelled'];

/** What the customer is told about their money, per stored refund state. */
const REFUND_LABEL = {
    // Never "refunded" until Stripe has actually said succeeded.
    pending: { text: 'Refund processing', tone: 'badge-warning' },
    succeeded: { text: 'Refunded', tone: 'badge-success' },
    failed: { text: 'Refund failed — we are on it', tone: 'badge-danger' },
};

const MyOrders = () => {
    const { token, reorder } = useStore();
    const navigate = useNavigate();
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [reorderingId, setReorderingId] = useState(null);
    const [cancellingId, setCancellingId] = useState(null);

    const handleReorder = async (orderId) => {
        setReorderingId(orderId);
        // reorder() reports what it skipped or capped; only a reorder that put
        // something in the cart is worth navigating there for.
        const addedSomething = await reorder(orderId);
        setReorderingId(null);
        if (addedSomething) navigate('/cart');
    };

    const fetchOrders = useCallback(
        async ({ notify = false, silent = false } = {}) => {
            try {
                const { data } = await api.post('/api/order/userorders', {});
                setOrders(data.data ?? []);
                if (notify) toast.success('Orders updated');
            } catch (error) {
                // A poll failing in the background should stay quiet.
                if (error.response?.status !== 401 && !silent) {
                    toast.error(errorMessage(error, 'Could not load your orders'));
                }
            } finally {
                setLoading(false);
                setRefreshing(false);
            }
        },
        []
    );

    useEffect(() => {
        // Loads the order history on mount. fetchOrders awaits before it sets
        // state, so this is a one-shot fetch rather than a cascading render.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (token) fetchOrders();
    }, [token, fetchOrders]);

    // An order still moving through the kitchen is worth polling for.
    const hasLiveOrders = orders.some((order) => !FINAL_STATUSES.includes(order.status));

    /*
     * Live status without a socket: re-read while the tab is visible and
     * something can still change. The interval is torn down when the tab is
     * hidden and rebuilt when it comes back, so a backgrounded tab costs
     * nothing, and it stops for good once every order is Delivered or
     * Cancelled.
     */
    useEffect(() => {
        if (!token || !hasLiveOrders) return;

        let timer = null;

        const stop = () => {
            if (timer) clearInterval(timer);
            timer = null;
        };

        const start = () => {
            if (timer || document.hidden) return;
            timer = setInterval(() => fetchOrders({ silent: true }), POLL_MS);
        };

        const onVisibilityChange = () => {
            if (document.hidden) {
                stop();
            } else {
                // Catch up immediately on return rather than waiting a full tick.
                fetchOrders({ silent: true });
                start();
            }
        };

        start();
        document.addEventListener('visibilitychange', onVisibilityChange);

        return () => {
            stop();
            document.removeEventListener('visibilitychange', onVisibilityChange);
        };
    }, [token, hasLiveOrders, fetchOrders]);

    const handleCancel = async (order) => {
        const confirmed = window.confirm(
            `Cancel order #${order._id.slice(-6).toUpperCase()}?\n\n` +
                `₹${order.amount} will be refunded to your original payment method. ` +
                'This cannot be undone.'
        );
        if (!confirmed) return;

        setCancellingId(order._id);
        try {
            const { data } = await api.post('/api/order/cancel', { orderId: order._id });
            toast.success(data.message ?? 'Order cancelled');
            // Patch from the server's copy so the refund state is accurate.
            setOrders((current) =>
                current.map((item) => (item._id === order._id ? data.data ?? item : item))
            );
        } catch (error) {
            toast.error(errorMessage(error, 'Could not cancel that order'), { duration: 6000 });
            // A 409 means it moved on or was already cancelled; re-read the truth.
            if (error.response?.status === 409) await fetchOrders({ silent: true });
        } finally {
            setCancellingId(null);
        }
    };

    const handleRefresh = () => {
        setRefreshing(true);
        // Passed as a reference, not called during render. The old build wrote
        // onClick={fetchOrders()}, which re-fetched on every render forever.
        fetchOrders({ notify: true });
    };

    return (
        <div className="my-orders">
            <div className="my-orders-head">
                <h2 className="section-heading">My orders</h2>
                <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={handleRefresh}
                    disabled={refreshing || loading}
                >
                    {refreshing ? 'Refreshing...' : 'Refresh'}
                </button>
            </div>

            {loading ? (
                <RowSkeleton count={3} />
            ) : orders.length === 0 ? (
                <div className="empty-state">
                    <span className="empty-emoji">📦</span>
                    <h3>No orders yet</h3>
                    <p>Once you place an order it will appear here with live status.</p>
                    <Link to="/" className="btn btn-primary">
                        Browse the menu
                    </Link>
                </div>
            ) : (
                <div className="orders-list">
                    {orders.map((order) => (
                        <article className="order-card card fade-in" key={order._id}>
                            <div className="order-card-top">
                                <div className="order-card-id">
                                    <img src={assets.parcel_icon} alt="" />
                                    <div>
                                        <p className="order-ref">
                                            Order #{order._id.slice(-6).toUpperCase()}
                                        </p>
                                        <p className="order-date muted">
                                            {formatDate(order.createdAt ?? order.date)}
                                        </p>
                                    </div>
                                </div>

                                <div className="order-card-meta">
                                    <span
                                        className={`badge ${
                                            order.payment ? 'badge-success' : 'badge-warning'
                                        }`}
                                    >
                                        {order.payment ? 'Paid' : 'Payment pending'}
                                    </span>
                                    {REFUND_LABEL[order.refund?.status] && (
                                        <span className={`badge ${REFUND_LABEL[order.refund.status].tone}`}>
                                            {REFUND_LABEL[order.refund.status].text}
                                        </span>
                                    )}
                                    <span className="order-amount">₹{order.amount}</span>
                                </div>
                            </div>

                            <p className="order-items">
                                {order.items
                                    .map((item) => `${item.name} × ${item.quantity}`)
                                    .join(', ')}
                            </p>

                            <div className="order-card-bottom">
                                <OrderTimeline status={order.status} />
                                <div className="order-card-buttons">
                                    {/* Cancelling is only possible before the
                                        kitchen starts, which is exactly the
                                        window the server enforces. */}
                                    {order.payment && order.status === 'Order Placed' && (
                                        <button
                                            type="button"
                                            className="btn btn-ghost btn-sm order-cancel"
                                            onClick={() => handleCancel(order)}
                                            disabled={cancellingId === order._id}
                                        >
                                            {cancellingId === order._id ? 'Cancelling...' : 'Cancel order'}
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        className="btn btn-ghost btn-sm order-reorder"
                                        onClick={() => handleReorder(order._id)}
                                        disabled={reorderingId === order._id}
                                    >
                                        {reorderingId === order._id ? 'Adding...' : 'Reorder'}
                                    </button>
                                </div>
                            </div>

                            {order.discount > 0 && (
                                <p className="order-saving muted">
                                    Saved ₹{order.discount}
                                    {order.promoCode ? ` with ${order.promoCode}` : ''}
                                </p>
                            )}
                        </article>
                    ))}
                </div>
            )}
        </div>
    );
};

export default MyOrders;
