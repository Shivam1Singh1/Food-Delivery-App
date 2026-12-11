import { useMemo } from 'react';
import './FoodDisplay.css';
import FoodItem from '../FoodItem/FoodItem';
import { FoodGridSkeleton } from '../Skeleton/Skeleton';
import useStore from '../../hooks/useStore';

const FoodDisplay = ({ category, setShowLogin }) => {
    const { food_list, foodLoading, searchQuery, setSearchQuery } = useStore();

    const visible = useMemo(() => {
        const query = searchQuery.trim().toLowerCase();

        return food_list.filter((item) => {
            const matchesCategory = category === 'All' || category === item.category;
            if (!matchesCategory) return false;
            if (!query) return true;

            return (
                item.name.toLowerCase().includes(query) ||
                item.description.toLowerCase().includes(query) ||
                item.category.toLowerCase().includes(query)
            );
        });
    }, [food_list, category, searchQuery]);

    const heading = searchQuery.trim()
        ? `Results for "${searchQuery.trim()}"`
        : category === 'All'
          ? 'Top dishes near you'
          : category;

    return (
        <section className="food-display" id="food-display">
            <div className="food-display-head">
                <h2 className="section-heading">{heading}</h2>
                {!foodLoading && (
                    <span className="food-count muted">
                        {visible.length} {visible.length === 1 ? 'dish' : 'dishes'}
                    </span>
                )}
            </div>

            {foodLoading ? (
                <FoodGridSkeleton />
            ) : visible.length === 0 ? (
                <div className="empty-state">
                    <span className="empty-emoji">🍽️</span>
                    <h3>Nothing matches that</h3>
                    <p>
                        {searchQuery.trim()
                            ? 'Try a different search term or clear the filters.'
                            : 'No dishes in this category yet.'}
                    </p>
                    {searchQuery.trim() && (
                        <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={() => setSearchQuery('')}
                        >
                            Clear search
                        </button>
                    )}
                </div>
            ) : (
                <div className="food-display-list">
                    {visible.map((item) => (
                        <FoodItem key={item._id} food={item} setShowLogin={setShowLogin} />
                    ))}
                </div>
            )}
        </section>
    );
};

export default FoodDisplay;
