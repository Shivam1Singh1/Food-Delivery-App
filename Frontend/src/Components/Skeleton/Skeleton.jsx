import './Skeleton.css';

/** Placeholder cards shown while the menu is still loading. */
export const FoodCardSkeleton = () => (
    <div className="skeleton-card">
        <div className="skeleton skeleton-img" />
        <div className="skeleton-body">
            <div className="skeleton skeleton-line w-70" />
            <div className="skeleton skeleton-line w-100" />
            <div className="skeleton skeleton-line w-40" />
        </div>
    </div>
);

export const FoodGridSkeleton = ({ count = 8 }) => (
    <div className="skeleton-grid">
        {Array.from({ length: count }, (_, index) => (
            <FoodCardSkeleton key={index} />
        ))}
    </div>
);

export const RowSkeleton = ({ count = 3 }) => (
    <div className="skeleton-rows">
        {Array.from({ length: count }, (_, index) => (
            <div className="skeleton skeleton-row" key={index} />
        ))}
    </div>
);
