import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import './List.css';
import { api, errorMessage, imageUrl } from '../../api/client';
import EditFoodModal from '../../Components/EditFoodModal/EditFoodModal';

const List = () => {
    const [list, setList] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [removingId, setRemovingId] = useState(null);
    const [togglingId, setTogglingId] = useState(null);
    const [editing, setEditing] = useState(null);

    const fetchList = useCallback(async () => {
        try {
            const { data } = await api.get('/api/food/list');
            setList(data.data ?? []);
        } catch (error) {
            toast.error(errorMessage(error, 'Could not load the food list'));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        fetchList();
    }, [fetchList]);

    const removeFood = async (food) => {
        // Deleting a menu item is destructive and cannot be undone.
        if (!window.confirm(`Remove "${food.name}" from the menu? This cannot be undone.`)) {
            return;
        }

        setRemovingId(food._id);
        try {
            const { data } = await api.post('/api/food/remove', { id: food._id });
            toast.success(data.message ?? 'Removed');
            // Refetch rather than trusting local state to match the server.
            await fetchList();
        } catch (error) {
            toast.error(errorMessage(error, 'Could not remove that item'));
        } finally {
            setRemovingId(null);
        }
    };

    /** Patches one row in place rather than refetching the whole menu. */
    const replaceInList = (updated) => {
        setList((current) =>
            current.map((item) => (item._id === updated._id ? updated : item))
        );
    };

    const toggleAvailability = async (food) => {
        const nextAvailable = food.isAvailable === false;
        setTogglingId(food._id);
        try {
            // isAvailable is the only field sent, so nothing else can drift.
            const { data } = await api.post('/api/food/update', {
                id: food._id,
                isAvailable: nextAvailable,
            });
            replaceInList(data.data);
            toast.success(nextAvailable ? `${food.name} is back in stock` : `${food.name} marked out of stock`);
        } catch (error) {
            toast.error(errorMessage(error, 'Could not change availability'));
        } finally {
            setTogglingId(null);
        }
    };

    const visible = useMemo(() => {
        const query = search.trim().toLowerCase();
        if (!query) return list;
        return list.filter(
            (item) =>
                item.name.toLowerCase().includes(query) ||
                item.category.toLowerCase().includes(query)
        );
    }, [list, search]);

    return (
        <div className="list">
            <div className="page-head">
                <div>
                    <h1 className="page-title">All dishes</h1>
                    <p className="page-subtitle">
                        {loading ? 'Loading...' : `${list.length} on the menu`}
                    </p>
                </div>
                <input
                    className="field list-search"
                    type="search"
                    placeholder="Search by name or category"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    aria-label="Search dishes"
                />
            </div>

            <div className="list-table card">
                <div className="list-table-format title">
                    <b>Image</b>
                    <b>Name</b>
                    <b>Category</b>
                    <b>Price</b>
                    <b>Rating</b>
                    <b>Action</b>
                </div>

                {loading ? (
                    Array.from({ length: 4 }, (_, index) => (
                        <div className="list-table-format is-skeleton" key={index}>
                            <div className="skeleton list-skeleton-img" />
                            <div className="skeleton list-skeleton-line" />
                            <div className="skeleton list-skeleton-line" />
                            <div className="skeleton list-skeleton-line" />
                            <div className="skeleton list-skeleton-line" />
                            <div className="skeleton list-skeleton-line" />
                        </div>
                    ))
                ) : visible.length === 0 ? (
                    <div className="empty-state">
                        <span className="empty-emoji">🍽️</span>
                        <h3>{list.length === 0 ? 'No dishes yet' : 'Nothing matches'}</h3>
                        <p>
                            {list.length === 0
                                ? 'Add your first dish from the Add Items page.'
                                : 'Try a different search term.'}
                        </p>
                    </div>
                ) : (
                    visible.map((item) => (
                        <div
                            key={item._id}
                            className={`list-table-format fade-in ${
                                item.isAvailable === false ? 'is-unavailable' : ''
                            }`}
                        >
                            <img src={imageUrl(item.image)} alt={item.name} loading="lazy" />
                            <p className="list-name">
                                {item.name}
                                {/* Unavailable dishes stay listed here. */}
                                {item.isAvailable === false && (
                                    <span className="badge badge-warning list-stock-flag">
                                        Out of stock
                                    </span>
                                )}
                            </p>
                            <p className="list-category">
                                <span className="badge badge-muted">{item.category}</span>
                            </p>
                            <p className="list-price">₹{item.price}</p>
                            <p className="list-rating">
                                {item.ratingCount > 0
                                    ? `★ ${item.ratingAverage} (${item.ratingCount})`
                                    : '—'}
                            </p>
                            <div className="list-actions">
                                <button
                                    type="button"
                                    onClick={() => setEditing(item)}
                                    className="btn btn-ghost btn-sm"
                                >
                                    Edit
                                </button>
                                <button
                                    type="button"
                                    onClick={() => toggleAvailability(item)}
                                    className="btn btn-ghost btn-sm"
                                    disabled={togglingId === item._id}
                                >
                                    {item.isAvailable === false ? 'In stock' : 'Out of stock'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => removeFood(item)}
                                    className="btn btn-danger btn-sm"
                                    disabled={removingId === item._id}
                                >
                                    {removingId === item._id ? 'Removing...' : 'Remove'}
                                </button>
                            </div>
                        </div>
                    ))
                )}
            </div>

            {editing && (
                <EditFoodModal
                    food={editing}
                    onClose={() => setEditing(null)}
                    onSaved={(updated) => {
                        replaceInList(updated);
                        setEditing(null);
                    }}
                />
            )}
        </div>
    );
};

export default List;
