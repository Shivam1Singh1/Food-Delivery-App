import './Header.css';

const Header = () => {
    // Previously a dead button; now scrolls to the menu section.
    const scrollToMenu = () => {
        document.querySelector('#explore-menu')?.scrollIntoView({ behavior: 'smooth' });
    };

    return (
        <section className="header">
            <div className="header-content fade-in">
                <span className="header-eyebrow">Delivered in 30 minutes</span>
                <h1>Order your favourite food here</h1>
                <p>
                    Explore our diverse menu, brimming with a delectable array of dishes crafted
                    from the finest ingredients and culinary expertise. Our mission is to satisfy
                    your cravings, one delicious meal at a time.
                </p>
                <div className="header-actions">
                    <button type="button" className="btn btn-primary" onClick={scrollToMenu}>
                        View Menu
                    </button>
                    <a href="#app-download" className="btn btn-ghost">
                        Get the app
                    </a>
                </div>
            </div>
        </section>
    );
};

export default Header;
