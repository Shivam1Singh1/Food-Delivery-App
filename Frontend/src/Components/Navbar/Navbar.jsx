import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import './Navbar.css';
import { assets } from '../../assets/assets';
import useStore from '../../hooks/useStore';

const NAV_LINKS = [
    { id: 'home', label: 'Home', to: '/' },
    { id: 'menu', label: 'Menu', hash: '#explore-menu' },
    { id: 'mobile-app', label: 'Mobile App', hash: '#app-download' },
    { id: 'contact-us', label: 'Contact Us', hash: '#footer' },
];

const Navbar = ({ setShowLogin }) => {
    const { cartCount, token, user, logout, searchQuery, setSearchQuery, theme, toggleTheme } =
        useStore();

    const [menu, setMenu] = useState('home');
    const [searchOpen, setSearchOpen] = useState(false);
    const [drawerOpen, setDrawerOpen] = useState(false);

    const navigate = useNavigate();
    const location = useLocation();
    const searchInputRef = useRef(null);

    useEffect(() => {
        if (searchOpen) searchInputRef.current?.focus();
    }, [searchOpen]);

    // The page behind an open drawer must not scroll.
    useEffect(() => {
        document.body.style.overflow = drawerOpen ? 'hidden' : '';
        return () => {
            document.body.style.overflow = '';
        };
    }, [drawerOpen]);

    // Escape closes the drawer, and navigating away closes it too.
    useEffect(() => {
        const onKeyDown = (event) => event.key === 'Escape' && setDrawerOpen(false);
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, []);

    // The drawer is closed by the handlers below rather than by an effect
    // watching the route, which would be a render-cascade.
    const closeDrawer = () => setDrawerOpen(false);

    const goToSection = (hash) => {
        setDrawerOpen(false);
        if (location.pathname !== '/') {
            navigate(`/${hash}`);
            return;
        }
        // Waits for the drawer to unmount so the scroll lands accurately.
        requestAnimationFrame(() =>
            document.querySelector(hash)?.scrollIntoView({ behavior: 'smooth' })
        );
    };

    const onSearchChange = (event) => {
        setSearchQuery(event.target.value);
        if (location.pathname !== '/') navigate('/');
    };

    const closeSearch = () => {
        setSearchOpen(false);
        setSearchQuery('');
    };

    const handleLogout = () => {
        logout();
        setDrawerOpen(false);
        navigate('/');
    };

    return (
        /*
         * The drawer is a sibling of <header>, not a child. The header carries
         * backdrop-filter, which makes it the containing block for any
         * position:fixed descendant -- that pinned the drawer to the 64px
         * header instead of the viewport.
         */
        <>
            <header className="navbar-wrap">
                <nav className="navbar app" aria-label="Main navigation">
                    <Link to="/" className="navbar-brand" onClick={() => setMenu('home')}>
                        <img src={assets.logo} alt="Tomato" className="logo" />
                    </Link>

                    <ul className="navbar-menu">
                        {NAV_LINKS.map((link) => (
                            <li key={link.id}>
                                {link.to ? (
                                    <Link
                                        to={link.to}
                                        onClick={() => setMenu(link.id)}
                                        className={menu === link.id ? 'active' : ''}
                                    >
                                        {link.label}
                                    </Link>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setMenu(link.id);
                                            goToSection(link.hash);
                                        }}
                                        className={menu === link.id ? 'active' : ''}
                                    >
                                        {link.label}
                                    </button>
                                )}
                            </li>
                        ))}
                    </ul>

                    <div className="navbar-right">
                        <div className={`navbar-search ${searchOpen ? 'open' : ''}`}>
                            {searchOpen && (
                                <input
                                    ref={searchInputRef}
                                    type="search"
                                    className="navbar-search-input"
                                    placeholder="Search dishes..."
                                    value={searchQuery}
                                    onChange={onSearchChange}
                                    onKeyDown={(event) => event.key === 'Escape' && closeSearch()}
                                    aria-label="Search dishes"
                                />
                            )}
                            <button
                                type="button"
                                className="icon-btn"
                                onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
                                aria-label={searchOpen ? 'Close search' : 'Search dishes'}
                            >
                                <img src={searchOpen ? assets.cross_icon : assets.search_icon} alt="" />
                            </button>
                        </div>

                        <button
                            type="button"
                            className="icon-btn theme-toggle"
                            onClick={toggleTheme}
                            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
                            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
                        >
                            {theme === 'dark' ? '☀️' : '\u{1F319}'}
                        </button>

                        <Link to="/cart" className="icon-btn cart-btn" aria-label="View cart">
                            <img src={assets.basket_icon} alt="" />
                            {cartCount > 0 && <span className="cart-count">{cartCount}</span>}
                        </Link>

                        {!token ? (
                            <button
                                type="button"
                                className="btn btn-primary navbar-signin"
                                onClick={() => setShowLogin(true)}
                            >
                                Sign In
                            </button>
                        ) : (
                            <div className="navbar-profile">
                                <button type="button" className="icon-btn" aria-label="Account menu">
                                    <img src={assets.profile_icon} alt="" />
                                </button>
                                <ul className="nav-profile-dropdown">
                                    {user?.name && (
                                        <li className="nav-profile-name">
                                            <span>Hi, {user.name.split(' ')[0]}</span>
                                        </li>
                                    )}
                                    <li>
                                        <button type="button" onClick={() => navigate('/myorders')}>
                                            <img src={assets.bag_icon} alt="" />
                                            <span>Orders</span>
                                        </button>
                                    </li>
                                    <li>
                                        <button type="button" onClick={handleLogout}>
                                            <img src={assets.logout_icon} alt="" />
                                            <span>Logout</span>
                                        </button>
                                    </li>
                                </ul>
                            </div>
                        )}

                        <button
                            type="button"
                            className="icon-btn navbar-burger"
                            onClick={() => setDrawerOpen((open) => !open)}
                            aria-label={drawerOpen ? 'Close menu' : 'Open menu'}
                            aria-expanded={drawerOpen}
                        >
                            <span className={`burger ${drawerOpen ? 'open' : ''}`} />
                        </button>
                    </div>
                </nav>
            </header>

            {/* Slide-in drawer, phones and small tablets only. */}
            <div
                className={`drawer-backdrop ${drawerOpen ? 'show' : ''}`}
                onClick={closeDrawer}
                role="presentation"
            />

            <aside
                className={`navbar-drawer ${drawerOpen ? 'open' : ''}`}
                aria-hidden={!drawerOpen}
                aria-label="Menu"
            >
                <div className="drawer-head">
                    <span className="drawer-title">
                        {token && user?.name ? `Hi, ${user.name.split(' ')[0]}` : 'Menu'}
                    </span>
                    <button
                        type="button"
                        className="icon-btn"
                        onClick={closeDrawer}
                        aria-label="Close menu"
                        tabIndex={drawerOpen ? 0 : -1}
                    >
                        <img src={assets.cross_icon} alt="" />
                    </button>
                </div>

                <ul className="drawer-links">
                    {NAV_LINKS.map((link) => (
                        <li key={link.id}>
                            {link.to ? (
                                <Link
                                    to={link.to}
                                    onClick={closeDrawer}
                                    tabIndex={drawerOpen ? 0 : -1}
                                >
                                    {link.label}
                                </Link>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => goToSection(link.hash)}
                                    tabIndex={drawerOpen ? 0 : -1}
                                >
                                    {link.label}
                                </button>
                            )}
                        </li>
                    ))}

                    <li>
                        <Link to="/cart" onClick={closeDrawer} tabIndex={drawerOpen ? 0 : -1}>
                            Cart {cartCount > 0 && <span className="drawer-pill">{cartCount}</span>}
                        </Link>
                    </li>

                    {token && (
                        <li>
                            <Link
                                to="/myorders"
                                onClick={closeDrawer}
                                tabIndex={drawerOpen ? 0 : -1}
                            >
                                My Orders
                            </Link>
                        </li>
                    )}
                </ul>

                <div className="drawer-foot">
                    <button
                        type="button"
                        className="btn btn-ghost btn-block"
                        onClick={toggleTheme}
                        tabIndex={drawerOpen ? 0 : -1}
                    >
                        {theme === 'dark' ? '☀️ Light mode' : '\u{1F319} Dark mode'}
                    </button>

                    {token ? (
                        <button
                            type="button"
                            className="btn btn-ghost btn-block drawer-logout"
                            onClick={handleLogout}
                            tabIndex={drawerOpen ? 0 : -1}
                        >
                            Log out
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="btn btn-primary btn-block"
                            onClick={() => {
                                setDrawerOpen(false);
                                setShowLogin(true);
                            }}
                            tabIndex={drawerOpen ? 0 : -1}
                        >
                            Sign In
                        </button>
                    )}
                </div>
            </aside>
        </>
    );
};

export default Navbar;
