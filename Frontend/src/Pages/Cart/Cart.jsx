import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import './Cart.css';
import { imageUrl } from '../../api/client';
import useStore from '../../hooks/useStore';

const Cart = ({ setShowLogin }) => {
    const {
        cartEntries,
        cartCount,
        addToCart,
        removeFromCart,
        subtotal,
        deliveryFee,
        discount,
        total,
        appliedPromo,
        applyPromo,
        removePromo,
        token,
    } = useStore();

    const [promoInput, setPromoInput] = useState('');
    const [applying, setApplying] = useState(false);
    const navigate = useNavigate();

    const handleApplyPromo = async (event) => {
        event.preventDefault();
        setApplying(true);
        const ok = await applyPromo(promoInput);
        if (ok) setPromoInput('');
        setApplying(false);
    };

    const handleCheckout = () => {
        if (!token) {
            setShowLogin(true);
            return;
        }
        navigate('/order');
    };

    const removeLine = (foodId, quantity) => {
        Array.from({ length: quantity }).forEach(() => removeFromCart(foodId));
    };

    if (cartCount === 0) {
        return (
            <div className="empty-state cart-empty">
                <span className="empty-emoji">🛒</span>
                <h3>Your cart is empty</h3>
                <p>Add a few dishes from the menu and they will show up here.</p>
                <Link to="/" className="btn btn-primary">
                    Browse the menu
                </Link>
            </div>
        );
    }

    return (
        <div className="cart">
            <div className="cart-items card">
                <div className="cart-items-title">
                    <p>Item</p>
                    <p>Title</p>
                    <p>Price</p>
                    <p>Quantity</p>
                    <p>Total</p>
                    <p>Remove</p>
                </div>

                {cartEntries.map(({ food, quantity }) => (
                    <div className="cart-item" key={food._id}>
                        <img src={imageUrl(food.image)} alt={food.name} loading="lazy" />

                        <p className="item-name">
                            {food.name}
                            {food.isAvailable === false && (
                                <span className="badge badge-warning cart-stock-flag">
                                    Out of stock
                                </span>
                            )}
                        </p>

                        <p className="cart-unit-price">
                            <span className="cell-label">Price</span>₹{food.price}
                        </p>

                        <div className="cart-qty">
                            <button
                                type="button"
                                onClick={() => removeFromCart(food._id)}
                                aria-label={`Remove one ${food.name}`}
                            >
                                −
                            </button>
                            <span>{quantity}</span>
                            {/* Adding more is blocked, removing never is. */}
                            <button
                                type="button"
                                onClick={() => addToCart(food._id)}
                                disabled={food.isAvailable === false}
                                aria-label={`Add one more ${food.name}`}
                            >
                                +
                            </button>
                        </div>

                        <p className="cart-line-total">
                            <span className="cell-label">Total</span>₹{food.price * quantity}
                        </p>

                        <button
                            type="button"
                            className="remove-button"
                            onClick={() => removeLine(food._id, quantity)}
                            aria-label={`Remove ${food.name} from cart`}
                        >
                            ✕
                        </button>
                    </div>
                ))}
            </div>

            <aside className="cart-summary">
                <div className="cart-total card">
                    <h2>Cart totals</h2>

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
                            <p>
                                Discount
                                {appliedPromo?.code && (
                                    <span className="promo-tag">{appliedPromo.code}</span>
                                )}
                            </p>
                            <p>−₹{discount}</p>
                        </div>
                    )}

                    <hr />

                    <div className="cart-total-details cart-grand-total">
                        <b>Total</b>
                        <b>₹{total}</b>
                    </div>

                    <button
                        type="button"
                        className="btn btn-primary btn-block checkout-button"
                        onClick={handleCheckout}
                    >
                        {token ? 'Proceed to checkout' : 'Sign in to checkout'}
                    </button>
                </div>

                <div className="cart-promocode card">
                    <p className="promocode-label">Have a promo code?</p>

                    {appliedPromo ? (
                        <div className="promo-applied">
                            <span className="badge badge-success">
                                {appliedPromo.code} applied — you saved ₹{discount}
                            </span>
                            <button type="button" className="promo-remove" onClick={removePromo}>
                                Remove
                            </button>
                        </div>
                    ) : (
                        <form className="cart-promocode-input" onSubmit={handleApplyPromo}>
                            <input
                                className="field"
                                type="text"
                                placeholder="Enter code"
                                value={promoInput}
                                onChange={(event) =>
                                    setPromoInput(event.target.value.toUpperCase())
                                }
                                aria-label="Promo code"
                            />
                            <button
                                type="submit"
                                className="btn btn-ghost"
                                disabled={applying || !promoInput.trim()}
                            >
                                {applying ? '...' : 'Apply'}
                            </button>
                        </form>
                    )}

                    <p className="promo-hint muted">Try WELCOME10 or FLAT100.</p>
                </div>
            </aside>

            {/*
             * Phone-only checkout bar. The summary card sits far below the
             * items on a narrow screen, so the total and the action follow
             * the customer down the page.
             */}
            <div className="cart-sticky-bar">
                <div className="cart-sticky-total">
                    <span className="muted">Total</span>
                    <strong>₹{total}</strong>
                </div>
                <button type="button" className="btn btn-primary" onClick={handleCheckout}>
                    {token ? 'Checkout' : 'Sign in'}
                </button>
            </div>
        </div>
    );
};

export default Cart;
