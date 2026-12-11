import './ExploreMenu.css';
import { categoryImages } from '../../assets/assets';
import useStore from '../../hooks/useStore';

const ExploreMenu = ({ category, setCategory }) => {
    // The category list is served by /api/config, which is the same list the
    // food schema validates against, so the chips cannot drift from the menu.
    const { categories } = useStore();

    const select = (name) => setCategory((current) => (current === name ? 'All' : name));

    return (
        <section className="explore-menu" id="explore-menu">
            <div className="explore-menu-head">
                <h2 className="section-heading">Explore our menu</h2>
                <p className="muted">
                    Select from our diverse menu, offering a delectable array of dishes. Pick a
                    category to narrow things down.
                </p>
            </div>

            <div className="explore-menu-list" role="group" aria-label="Food categories">
                <button
                    type="button"
                    className={`category-chip ${category === 'All' ? 'active' : ''}`}
                    onClick={() => setCategory('All')}
                    aria-pressed={category === 'All'}
                >
                    <span className="chip-all">All</span>
                    <span className="category-name">Everything</span>
                </button>

                {categories.map((name) => (
                    <button
                        type="button"
                        key={name}
                        className={`category-chip ${category === name ? 'active' : ''}`}
                        onClick={() => select(name)}
                        aria-pressed={category === name}
                    >
                        {/* A category with no bundled art falls back to its initial. */}
                        {categoryImages[name] ? (
                            <img src={categoryImages[name]} alt="" />
                        ) : (
                            <span className="chip-all">{name.charAt(0)}</span>
                        )}
                        <span className="category-name">{name}</span>
                    </button>
                ))}
            </div>
        </section>
    );
};

export default ExploreMenu;
