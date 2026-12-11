import { useState } from 'react';
import './FoodItem.css';
import { assets } from '../../assets/assets';
import { imageUrl } from '../../api/client';
import StarRating from '../StarRating/StarRating';
import useStore from '../../hooks/useStore';

const FoodItem = ({ food, setShowLogin }) => {
    const { _id, name, price, description, image, ratingAverage, ratingCount } = food;
    const { cartItems, addToCart, removeFromCart, token, rateFood } = useStore();
    const [imageFailed, setImageFailed] = useState(false);

    const quantity = cartItems[_id] ?? 0;
    // Only an explicit false is out of stock: a dish saved before the field
    // existed has no value and is still orderable.
    const outOfStock = food.isAvailable === false;

    const handleRate = (value) => {
        if (!token) {
            setShowLogin?.(true);
            return;
        }
        rateFood(_id, value);
    };

    return (
        <article className={`food-item fade-in ${outOfStock ? 'is-unavailable' : ''}`}>
            <div className="food-item-img-container">
                {outOfStock && <span className="food-item-stock-badge">Out of stock</span>}
                {imageFailed ? (
                    <div className="food-item-img-fallback" aria-hidden="true">
                        🍴
                    </div>
                ) : (
                    <img
                        className="food-item-image"
                        src={imageUrl(image)}
                        alt={name}
                        loading="lazy"
                        onError={() => setImageFailed(true)}
                    />
                )}

                {outOfStock ? (
                    // Nothing to add, but an item already in the cart keeps its
                    // counter below so it can still be removed.
                    quantity > 0 && (
                        <div className="food-item-counter">
                            <button
                                type="button"
                                onClick={() => removeFromCart(_id)}
                                aria-label={`Remove one ${name}`}
                            >
                                <img src={assets.remove_icon_red} alt="" />
                            </button>
                            <p aria-live="polite">{quantity}</p>
                        </div>
                    )
                ) : quantity === 0 ? (
                    <button
                        type="button"
                        className="add"
                        onClick={() => addToCart(_id)}
                        aria-label={`Add ${name} to cart`}
                    >
                        <img src={assets.add_icon_white} alt="" />
                    </button>
                ) : (
                    <div className="food-item-counter">
                        <button
                            type="button"
                            onClick={() => removeFromCart(_id)}
                            aria-label={`Remove one ${name}`}
                        >
                            <img src={assets.remove_icon_red} alt="" />
                        </button>
                        <p aria-live="polite">{quantity}</p>
                        <button
                            type="button"
                            onClick={() => addToCart(_id)}
                            aria-label={`Add one more ${name}`}
                        >
                            <img src={assets.add_icon_green} alt="" />
                        </button>
                    </div>
                )}
            </div>

            <div className="food-item-info">
                <div className="food-item-name-rating">
                    <h3>{name}</h3>
                    <span className="food-item-price">₹{price}</span>
                </div>

                <p className="food-item-desc">{description}</p>

                <div className="food-item-footer">
                    <StarRating
                        value={ratingAverage ?? 0}
                        count={ratingCount ?? 0}
                        onRate={handleRate}
                    />
                    <span className="food-item-category">{food.category}</span>
                </div>
            </div>
        </article>
    );
};

export default FoodItem;
