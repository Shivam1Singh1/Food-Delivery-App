import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import './PlaceOrder.css';
import { api, errorMessage } from '../../api/client';
import useStore from '../../hooks/useStore';

const EMPTY_ADDRESS = {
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

    const [data, setData] = useState(() => {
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
    const emailValue = data.email || user?.email || '';

    // Nothing to pay for means nothing to do here.
    useEffect(() => {
        if (token && cartCount === 0 && !submitting) {
            navigate('/cart', { replace: true });
        }
    }, [token, cartCount, submitting, navigate]);

    const onChangeHandler = (event) => {
        const { name, value } = event.target;
        setData((current) => ({ ...current, [name]: value }));
    };

    const placeOrder = async (event) => {
        event.preventDefault();
        setSubmitting(true);

        try {
            localStorage.setItem(ADDRESS_KEY, JSON.stringify({ ...data, email: emailValue }));

            /*
             * Only the address and the promo code are sent. The server reads the
             * cart from the database and prices it there, so the client can no
             * longer influence the amount charged. This also removes the old
             * `total + 120` bug that double-counted the delivery fee.
             */
            const response = await api.post('/api/order/place', {
                address: { ...data, email: emailValue },
                promoCode: appliedPromo?.code ?? null,
            });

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

                <div className="multi-fields">
                    <input
                        className="field"
                        type="text"
                        placeholder="First name"
                        name="firstName"
                        value={data.firstName}
                        onChange={onChangeHandler}
                        autoComplete="given-name"
                        required
                    />
                    <input
                        className="field"
                        type="text"
                        placeholder="Last name"
                        name="lastName"
                        value={data.lastName}
                        onChange={onChangeHandler}
                        autoComplete="family-name"
                        required
                    />
                </div>

                <input
                    className="field"
                    type="email"
                    placeholder="Email address"
                    name="email"
                    value={emailValue}
                    onChange={onChangeHandler}
                    autoComplete="email"
                    required
                />

                <input
                    className="field"
                    type="text"
                    placeholder="Street"
                    name="street"
                    value={data.street}
                    onChange={onChangeHandler}
                    autoComplete="street-address"
                    required
                />

                <div className="multi-fields">
                    <input
                        className="field"
                        type="text"
                        placeholder="City"
                        name="city"
                        value={data.city}
                        onChange={onChangeHandler}
                        autoComplete="address-level2"
                        required
                    />
                    <input
                        className="field"
                        type="text"
                        placeholder="State"
                        name="state"
                        value={data.state}
                        onChange={onChangeHandler}
                        autoComplete="address-level1"
                        required
                    />
                </div>

                <div className="multi-fields">
                    <input
                        className="field"
                        type="text"
                        placeholder="Zip code"
                        name="zipCode"
                        value={data.zipCode}
                        onChange={onChangeHandler}
                        autoComplete="postal-code"
                        inputMode="numeric"
                        required
                    />
                    <input
                        className="field"
                        type="text"
                        placeholder="Country"
                        name="country"
                        value={data.country}
                        onChange={onChangeHandler}
                        autoComplete="country-name"
                        required
                    />
                </div>

                <input
                    className="field"
                    type="tel"
                    placeholder="Phone"
                    name="phone"
                    value={data.phone}
                    onChange={onChangeHandler}
                    autoComplete="tel"
                    required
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
