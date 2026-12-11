import { Link } from 'react-router-dom';

const NotFound = () => (
    <div className="empty-state" style={{ minHeight: '60vh' }}>
        <span style={{ fontSize: '2.5rem' }}>🧭</span>
        <h3>Page not found</h3>
        <p>The page you were looking for does not exist.</p>
        <Link to="/" className="btn btn-primary">
            Back to the menu
        </Link>
    </div>
);

export default NotFound;
