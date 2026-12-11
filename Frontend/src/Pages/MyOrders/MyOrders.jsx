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

const MyOrders = () => {
    const { token, reorder } = useStore();
    const navigate = useNavigate();
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [reorderingId, setReorderingId] = useState(null);

    const handleReorder = async (orderId) => {
        setReorderingId(orderId);
        // reorder() reports what it skipped or capped; only a reorder that put
        // something in the cart is worth navigating there for.
        const addedSomething = await reorder(orderId);
        setReorderingId(null);
        if (addedSomething) navigate('/cart');
    };

    const fetchOrders = useCallback(
        async ({ notify = false } = {}) => {
            try {
                const { data } = await api.post('/api/order/userorders', {});
                setOrders(data.data ?? []);
                if (notify) toast.success('Orders updated');
            } catch (error) {
                if (error.response?.status !== 401) {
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
                                <button
                                    type="button"
                                    className="btn btn-ghost btn-sm order-reorder"
                                    onClick={() => handleReorder(order._id)}
                                    disabled={reorderingId === order._id}
                                >
                                    {reorderingId === order._id ? 'Adding...' : 'Reorder'}
                                </button>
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
