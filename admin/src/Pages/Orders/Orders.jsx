import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import './Orders.css';
import { assets } from '../../assets/assets';
import { api, errorMessage } from '../../api/client';
import useConfig from '../../hooks/useConfig';

/*
 * Refund state as the admin sees it. "Refunded" is reserved for a refund
 * Stripe has actually confirmed; anything still in flight reads as processing.
 */
const REFUND_TEXT = {
    pending: 'Refund processing',
    succeeded: 'Refunded',
    failed: 'Refund failed',
};

const REFUND_TONE = {
    pending: 'badge-warning',
    succeeded: 'badge-success',
    failed: 'badge-danger',
};

const STATUS_TONE = {
    'Order Placed': 'badge-info',
    'Food Processing': 'badge-warning',
    'Out for delivery': 'badge-info',
    Delivered: 'badge-success',
    Cancelled: 'badge-danger',
};

const formatDate = (value) =>
    value
        ? new Date(value).toLocaleString(undefined, {
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
          })
        : '';

const Orders = () => {
    const { allStatuses, nextStatuses } = useConfig();
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState('All');
    const [updatingId, setUpdatingId] = useState(null);

    const fetchAllOrders = useCallback(async () => {
        try {
            const { data } = await api.get('/api/order/list');
            setOrders(data.data ?? []);
        } catch (error) {
            if (![401, 403].includes(error.response?.status)) {
                toast.error(errorMessage(error, 'Could not load orders'));
            }
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        fetchAllOrders();
    }, [fetchAllOrders]);

    const statusHandler = async (event, order) => {
        const status = event.target.value;
        if (!status || status === order.status) return;

        /*
         * Cancelling now refunds through Stripe on the server, so the warning
         * says what will actually happen. The select is controlled, so
         * declining here simply leaves it showing the real status.
         */
        if (status === 'Cancelled') {
            const confirmed = window.confirm(
                `Cancel order #${order._id.slice(-6).toUpperCase()}?\n\n` +
                    `₹${order.amount} will be refunded to the customer through Stripe ` +
                    `automatically. If the refund fails you can retry it from this page.\n\n` +
                    `Cancelling is final: the order cannot be moved afterwards.`
            );
            if (!confirmed) return;
        }

        setUpdatingId(order._id);

        try {
            const { data } = await api.post('/api/order/status', {
                orderId: order._id,
                status,
            });
            // Patch in place so the list does not jump while the admin works.
            setOrders((current) =>
                current.map((item) =>
                    item._id === order._id ? data.data ?? { ...item, status } : item
                )
            );
            toast.success('Status updated');
        } catch (error) {
            toast.error(errorMessage(error, 'Could not update that order'));
            // A 409 means this order moved elsewhere; refetch so the row is honest.
            if (error.response?.status === 409) await fetchAllOrders();
        } finally {
            setUpdatingId(null);
        }
    };

    const retryRefund = async (order) => {
        setUpdatingId(order._id);
        try {
            const { data } = await api.post('/api/order/refund/retry', { orderId: order._id });
            toast.success(data.message);
            setOrders((current) =>
                current.map((item) => (item._id === order._id ? data.data ?? item : item))
            );
        } catch (error) {
            toast.error(errorMessage(error, 'Could not retry that refund'));
            // A 409 means another admin claimed it, or it already succeeded.
            if (error.response?.status === 409) await fetchAllOrders();
        } finally {
            setUpdatingId(null);
        }
    };

    const visible = useMemo(
        () => (filter === 'All' ? orders : orders.filter((order) => order.status === filter)),
        [orders, filter]
    );

    return (
        <div className="orders">
            <div className="page-head">
                <div>
                    <h1 className="page-title">Orders</h1>
                    <p className="page-subtitle">
                        {loading ? 'Loading...' : `${orders.length} paid orders`}
                    </p>
                </div>

                <div className="orders-controls">
                    <select
                        className="select orders-filter"
                        value={filter}
                        onChange={(event) => setFilter(event.target.value)}
                        aria-label="Filter by status"
                    >
                        <option value="All">All statuses</option>
                        {allStatuses.map((status) => (
                            <option value={status} key={status}>
                                {status}
                            </option>
                        ))}
                    </select>
                    <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={fetchAllOrders}
                        disabled={loading}
                    >
                        Refresh
                    </button>
                </div>
            </div>

            {loading ? (
                <div className="order-list">
                    {Array.from({ length: 3 }, (_, index) => (
                        <div className="skeleton order-skeleton" key={index} />
                    ))}
                </div>
            ) : visible.length === 0 ? (
                <div className="empty-state card">
                    <span className="empty-emoji">📦</span>
                    <h3>{orders.length === 0 ? 'No paid orders yet' : 'Nothing in this status'}</h3>
                    <p>
                        {orders.length === 0
                            ? 'Orders appear here once a customer completes payment.'
                            : 'Try a different filter.'}
                    </p>
                </div>
            ) : (
                <div className="order-list">
                    {visible.map((order) => (
                        <article key={order._id} className="order-item card fade-in">
                            <img src={assets.parcel_icon} alt="" className="order-icon" />

                            <div className="order-body">
                                <p className="order-item-food">
                                    {order.items
                                        .map((item) => `${item.name} × ${item.quantity}`)
                                        .join(', ')}
                                </p>

                                <p className="order-item-name">
                                    {order.address.firstName} {order.address.lastName}
                                </p>

                                <div className="order-item-address">
                                    <p>{order.address.street},</p>
                                    <p>
                                        {order.address.city}, {order.address.state},{' '}
                                        {order.address.country}, {order.address.zipCode}
                                    </p>
                                </div>

                                <p className="order-item-phone">{order.address.phone}</p>
                            </div>

                            <div className="order-meta">
                                <span className="order-count">
                                    {order.items.length}{' '}
                                    {order.items.length === 1 ? 'item' : 'items'}
                                </span>
                                <span className="order-amount">₹{order.amount}</span>
                                {order.promoCode && (
                                    <span className="badge badge-success">
                                        {order.promoCode} −₹{order.discount}
                                    </span>
                                )}
                                <span className="order-date">
                                    {formatDate(order.createdAt ?? order.date)}
                                </span>
                            </div>

                            <div className="order-status">
                                <span className={`badge ${STATUS_TONE[order.status] ?? 'badge-muted'}`}>
                                    {order.status}
                                </span>

                                {/* Refund state, and a way to retry a failure. */}
                                {REFUND_TONE[order.refund?.status] && (
                                    <span className={`badge ${REFUND_TONE[order.refund.status]}`}>
                                        {REFUND_TEXT[order.refund.status]}
                                    </span>
                                )}
                                {order.refund?.status === 'failed' && (
                                    <>
                                        <span className="order-refund-error" title={order.refund.lastError}>
                                            {order.refund.lastError}
                                        </span>
                                        <button
                                            type="button"
                                            className="btn btn-ghost btn-sm"
                                            onClick={() => retryRefund(order)}
                                            disabled={updatingId === order._id}
                                        >
                                            {updatingId === order._id ? 'Retrying...' : 'Retry refund'}
                                        </button>
                                    </>
                                )}
                                {/*
                                  * Only the moves the API will accept are
                                  * offered: forward along the lifecycle, or
                                  * Cancelled. A final order has none, so the
                                  * select is disabled outright.
                                  */}
                                <select
                                    className="select"
                                    onChange={(event) => statusHandler(event, order)}
                                    value={order.status}
                                    disabled={
                                        updatingId === order._id ||
                                        nextStatuses(order.status).length === 0
                                    }
                                    aria-label={`Update status for order ${order._id}`}
                                >
                                    <option value={order.status} disabled>
                                        {order.status}
                                    </option>
                                    {nextStatuses(order.status).map((status) => (
                                        <option value={status} key={status}>
                                            {status === 'Cancelled'
                                                ? 'Cancel order'
                                                : `Move to ${status}`}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </article>
                    ))}
                </div>
            )}
        </div>
    );
};

export default Orders;
