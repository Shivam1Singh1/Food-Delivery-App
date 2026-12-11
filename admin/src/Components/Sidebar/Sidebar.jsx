import { NavLink } from 'react-router-dom';
import './Sidebar.css';

/*
 * Emoji rather than the bundled PNGs: there are only two icon images in
 * assets, so three of these entries would otherwise share a glyph.
 */
const LINKS = [
    { to: '/', label: 'Dashboard', icon: '\u{1F4CA}', end: true },
    { to: '/add', label: 'Add Items', icon: '➕' },
    { to: '/list', label: 'List Items', icon: '\u{1F37D}️' },
    { to: '/orders', label: 'Orders', icon: '\u{1F4E6}' },
    { to: '/promos', label: 'Promo Codes', icon: '\u{1F39F}️' },
];

const Sidebar = () => (
    <nav className="sidebar" aria-label="Admin sections">
        <ul className="sidebar-options">
            {LINKS.map((link) => (
                <li key={link.to}>
                    <NavLink
                        to={link.to}
                        end={link.end}
                        className={({ isActive }) =>
                            `sidebar-option ${isActive ? 'active' : ''}`
                        }
                    >
                        <span className="sidebar-icon" aria-hidden="true">
                            {link.icon}
                        </span>
                        <span>{link.label}</span>
                    </NavLink>
                </li>
            ))}
        </ul>
    </nav>
);

export default Sidebar;
