import { useState } from 'react';
import './StarRating.css';

const STARS = [1, 2, 3, 4, 5];

/**
 * Read-only by default. Pass onRate to make it interactive, which is how a
 * signed-in customer scores a dish.
 */
const StarRating = ({ value = 0, count, onRate, size = 'sm' }) => {
    const [hovered, setHovered] = useState(0);
    const interactive = typeof onRate === 'function';
    const shown = hovered || value;

    return (
        <div className={`star-rating star-rating-${size}`}>
            <div
                className={`stars ${interactive ? 'interactive' : ''}`}
                onMouseLeave={() => setHovered(0)}
                role={interactive ? 'radiogroup' : 'img'}
                aria-label={
                    interactive ? 'Rate this dish' : `Rated ${value} out of 5`
                }
            >
                {STARS.map((star) => {
                    // A half-filled star needs a clipped overlay, not a different glyph.
                    const fill = Math.max(0, Math.min(1, shown - star + 1));

                    const star_el = (
                        <span className="star" key={star}>
                            <span className="star-bg">★</span>
                            <span className="star-fg" style={{ width: `${fill * 100}%` }}>
                                ★
                            </span>
                        </span>
                    );

                    if (!interactive) return star_el;

                    return (
                        <button
                            type="button"
                            key={star}
                            className="star-btn"
                            onMouseEnter={() => setHovered(star)}
                            onClick={() => onRate(star)}
                            role="radio"
                            aria-checked={value === star}
                            aria-label={`${star} star${star > 1 ? 's' : ''}`}
                        >
                            {star_el}
                        </button>
                    );
                })}
            </div>

            {value > 0 && <span className="rating-value">{value.toFixed(1)}</span>}
            {typeof count === 'number' && count > 0 && (
                <span className="rating-count">({count})</span>
            )}
            {value === 0 && !count && <span className="rating-count">No ratings yet</span>}
        </div>
    );
};

export default StarRating;
