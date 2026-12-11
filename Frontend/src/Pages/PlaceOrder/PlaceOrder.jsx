import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import './PlaceOrder.css';
import { api, errorMessage } from '../../api/client';
import AddressBook from '../../Components/AddressBook/AddressBook';
import { EMPTY_ADDRESS } from '../../Components/AddressBook/emptyAddress';
import useStore from '../../hooks/useStore';

const ADDRESS_KEY = 'lastAddress';

const PlaceOrder = () => {
    const {
        cartEntries,
        cartCount,
        subtotal,
        deliveryFee,
        discount,
        total,
        appliedPromo,
        token,
        user,
        refreshCart,
    } = useStore();

    /*
     * null means "use a new address", which is also the starting point for a
     * customer with nothing saved. AddressBook selects the default once it has
     * loaded the list.
     */
    const [selectedAddressId, setSelectedAddressId] = useState(null);

    const [draft, setDraft] = useState(() => {
        // Pre-fills from the last order so repeat customers do not retype everything.
        try {
            const saved = JSON.parse(localStorage.getItem(ADDRESS_KEY) ?? 'null');
            return saved ? { ...EMPTY_ADDRESS, ...saved } : EMPTY_ADDRESS;
        } catch {
            return EMPTY_ADDRESS;
        }
    });
    const [submitting, setSubmitting] = useState(false);
    const navigate = useNavigate();

    /*
     * Derived rather than copied into state by an effect: the field shows the
     * account email until the customer types something else.
     */
    const emailValue = draft.email || user?.email || '';

    // Nothing to pay for means nothing to do here.
    useEffect(() => {
        if (token && cartCount === 0 && !submitting) {
            navigate('/cart', { replace: true });
        }
    }, [token, cartCount, submitting, navigate]);

    const placeOrder = async (event) => {
        event.preventDefault();
        setSubmitting(true);

        try {
            /*
             * Either a saved addressId or an inline address is sent, never both.
             * The server reads a saved id out of the caller's own addresses, so
             * one belonging to another account cannot be used.
             *
             * Only the address and the promo code go up: the cart is read and
             * priced server-side, so the client cannot influence the amount.
             */
            const payload = { promoCode: appliedPromo?.code ?? null };

            if (selectedAddressId) {
                payload.addressId = selectedAddressId;
            } else {
                localStorage.setItem(ADDRESS_KEY, JSON.stringify({ ...draft, email: emailValue }));
                payload.address = { ...draft, email: emailValue };
            }

            const response = await api.post('/api/order/place', payload);
            window.location.assign(response.data.session_url);
        } catch (error) {
            toast.error(errorMessage(error, 'Could not start checkout'), { duration: 6000 });

            /*
             * A 409 means the server refused the cart as it stands -- and when
             * the reason was a deleted dish it has already pruned the stored
             * cart. Re-reading it keeps the summary honest and lets the next
             * attempt succeed.
             */
            if (error.response?.status === 409) {
                await refreshCart();
                navigate('/cart');
            }

            setSubmitting(false);
        }
    };

    return (
        <form onSubmit={placeOrder} className="place-order">
            <div className="place-order-left card">
                <h2 className="title">Delivery information</h2>

                <AddressBook
                    selectedId={selectedAddressId}
                    onSelect={setSelectedAddressId}
                    draft={{ ...draft, email: emailValue }}
                    onDraftChange={setDraft}
                />
            </div>

            <aside className="place-order-right">
                <div className="cart-total card">
                    <h2>Order summary</h2>

                    <ul className="order-lines">
                        {cartEntries.map(({ food, quantity }) => (
                            <li key={food._id}>
                                <span className="order-line-name">
                                    {food.name} <em>× {quantity}</em>
                                </span>
                                <span>₹{food.price * quantity}</span>
                            </li>
                        ))}
                    </ul>

                    <hr />

                    <div className="cart-total-details">
                        <p>Subtotal</p>
                        <p>₹{subtotal}</p>
                    </div>
                    <div className="cart-total-details">
                        <p>Delivery fee</p>
                        <p>₹{deliveryFee}</p>
                    </div>
                    {discount > 0 && (
                        <div className="cart-total-details discount-row">
                            <p>Discount {appliedPromo?.code && `(${appliedPromo.code})`}</p>
                            <p>−₹{discount}</p>
                        </div>
                    )}

                    <hr />

                    <div className="cart-total-details cart-grand-total">
                        <b>Total</b>
                        <b>₹{total}</b>
                    </div>

                    <button
                        type="submit"
                        className="btn btn-primary btn-block"
                        disabled={submitting || cartCount === 0}
                    >
                        {submitting ? 'Redirecting to payment...' : 'Proceed to payment'}
                    </button>

                    <p className="secure-note muted">Payments are processed securely by Stripe.</p>
                </div>
            </aside>
        </form>
    );
};

export default PlaceOrder;
