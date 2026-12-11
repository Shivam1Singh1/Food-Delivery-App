import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import './Dashboard.css';
import { api, errorMessage } from '../../api/client';

const STATS = [
    { key: 'revenue', label: 'Revenue', prefix: '₹', tone: 'success' },
    { key: 'orders', label: 'Paid orders', tone: 'info' },
    { key: 'pending', label: 'In progress', tone: 'warning' },
    { key: 'dishes', label: 'Dishes on menu', tone: 'muted' },
];

const Dashboard = () => {
    const [stats, setStats] = useState(null);
    const [loading, setLoading] = useState(true);

    const fetchStats = useCallback(async () => {
        try {
            const { data } = await api.get('/api/order/stats');
            setStats(data.data);
        } catch (error) {
            if (![401, 403].includes(error.response?.status)) {
                toast.error(errorMessage(error, 'Could not load dashboard stats'));
            }
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        fetchStats();
    }, [fetchStats]);

    return (
        <div className="dashboard">
            <div className="page-head">
                <div>
                    <h1 className="page-title">Dashboard</h1>
                    <p className="page-subtitle">An overview of the store right now.</p>
                </div>
                <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={fetchStats}
                    disabled={loading}
                >
                    Refresh
                </button>
            </div>

            <div className="stat-grid">
                {STATS.map((stat) => (
                    <div className={`stat-card card tone-${stat.tone}`} key={stat.key}>
                        <p className="stat-label">{stat.label}</p>
                        {loading ? (
                            <div className="skeleton stat-skeleton" />
                        ) : (
                            <p className="stat-value">
                                {stat.prefix ?? ''}
                                {(stats?.[stat.key] ?? 0).toLocaleString()}
                            </p>
                        )}
                    </div>
                ))}
            </div>

            <div className="quick-links">
                <h2 className="quick-links-title">Quick actions</h2>
                <div className="quick-links-grid">
                    <Link to="/add" className="quick-link card">
                        <span className="quick-link-emoji">➕</span>
                        <span>
                            <strong>Add a dish</strong>
                            <em>Put a new item on the menu</em>
                        </span>
                    </Link>
                    <Link to="/orders" className="quick-link card">
                        <span className="quick-link-emoji">📦</span>
                        <span>
                            <strong>Manage orders</strong>
                            <em>Move orders through the kitchen</em>
                        </span>
                    </Link>
                    <Link to="/promos" className="quick-link card">
                        <span className="quick-link-emoji">🎟️</span>
                        <span>
                            <strong>Promo codes</strong>
                            <em>Create and retire discounts</em>
                        </span>
                    </Link>
                </div>
            </div>
        </div>
    );
};

export default Dashboard;
