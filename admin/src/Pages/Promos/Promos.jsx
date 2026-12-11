import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import './Promos.css';
import { api, errorMessage } from '../../api/client';

const EMPTY = {
    code: '',
    type: 'percent',
    value: '',
    minOrder: '',
    maxDiscount: '',
    usageLimit: '',
    expiresAt: '',
};

const formatDate = (value) =>
    value ? new Date(value).toLocaleDateString(undefined, { dateStyle: 'medium' }) : 'No expiry';

const Promos = () => {
    const [promos, setPromos] = useState([]);
    const [loading, setLoading] = useState(true);
    const [form, setForm] = useState(EMPTY);
    const [submitting, setSubmitting] = useState(false);
    const [busyId, setBusyId] = useState(null);

    const fetchPromos = useCallback(async () => {
        try {
            const { data } = await api.get('/api/promo/list');
            setPromos(data.data ?? []);
        } catch (error) {
            if (![401, 403].includes(error.response?.status)) {
                toast.error(errorMessage(error, 'Could not load promo codes'));
            }
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        fetchPromos();
    }, [fetchPromos]);

    const onChange = (event) => {
        const { name, value } = event.target;
        setForm((current) => ({
            ...current,
            [name]: name === 'code' ? value.toUpperCase() : value,
        }));
    };

    const onSubmit = async (event) => {
        event.preventDefault();

        if (form.type === 'percent' && Number(form.value) > 100) {
            toast.error('A percentage discount cannot exceed 100');
            return;
        }

        setSubmitting(true);
        try {
            await api.post('/api/promo/add', {
                code: form.code,
                type: form.type,
                value: Number(form.value),
                minOrder: Number(form.minOrder) || 0,
                maxDiscount: Number(form.maxDiscount) || 0,
                usageLimit: Number(form.usageLimit) || 0,
                expiresAt: form.expiresAt || null,
            });
            toast.success(`${form.code} created`);
            setForm(EMPTY);
            await fetchPromos();
        } catch (error) {
            toast.error(errorMessage(error, 'Could not create that promo code'));
        } finally {
            setSubmitting(false);
        }
    };

    const toggle = async (promo) => {
        setBusyId(promo._id);
        try {
            const { data } = await api.post('/api/promo/toggle', { id: promo._id });
            setPromos((current) =>
                current.map((item) => (item._id === promo._id ? data.data : item))
            );
            toast.success(data.message);
        } catch (error) {
            toast.error(errorMessage(error, 'Could not update that promo code'));
        } finally {
            setBusyId(null);
        }
    };

    const remove = async (promo) => {
        if (!window.confirm(`Delete ${promo.code}? This cannot be undone.`)) return;

        setBusyId(promo._id);
        try {
            await api.post('/api/promo/remove', { id: promo._id });
            toast.success(`${promo.code} removed`);
            await fetchPromos();
        } catch (error) {
            toast.error(errorMessage(error, 'Could not remove that promo code'));
        } finally {
            setBusyId(null);
        }
    };

    const describe = (promo) =>
        promo.type === 'percent'
            ? `${promo.value}% off${promo.maxDiscount ? `, max ₹${promo.maxDiscount}` : ''}`
            : `₹${promo.value} off`;

    return (
        <div className="promos">
            <div className="page-head">
                <div>
                    <h1 className="page-title">Promo codes</h1>
                    <p className="page-subtitle">
                        Discounts are re-validated on the server when an order is placed.
                    </p>
                </div>
            </div>

            <div className="promos-layout">
                <form className="promo-form card" onSubmit={onSubmit}>
                    <h2 className="promo-form-title">Create a code</h2>

                    <label className="flex-col promo-field">
                        <span className="label">Code</span>
                        <input
                            className="field"
                            name="code"
                            value={form.code}
                            onChange={onChange}
                            placeholder="WELCOME10"
                            required
                        />
                    </label>

                    <div className="promo-row">
                        <label className="flex-col promo-field">
                            <span className="label">Type</span>
                            <select
                                className="select"
                                name="type"
                                value={form.type}
                                onChange={onChange}
                            >
                                <option value="percent">Percentage</option>
                                <option value="flat">Flat amount</option>
                            </select>
                        </label>

                        <label className="flex-col promo-field">
                            <span className="label">
                                {form.type === 'percent' ? 'Percent off' : 'Rupees off'}
                            </span>
                            <input
                                className="field"
                                type="number"
                                name="value"
                                value={form.value}
                                onChange={onChange}
                                min="1"
                                max={form.type === 'percent' ? 100 : undefined}
                                required
                            />
                        </label>
                    </div>

                    <div className="promo-row">
                        <label className="flex-col promo-field">
                            <span className="label">Minimum order (₹)</span>
                            <input
                                className="field"
                                type="number"
                                name="minOrder"
                                value={form.minOrder}
                                onChange={onChange}
                                min="0"
                                placeholder="0"
                            />
                        </label>

                        <label className="flex-col promo-field">
                            <span className="label">Max discount (₹)</span>
                            <input
                                className="field"
                                type="number"
                                name="maxDiscount"
                                value={form.maxDiscount}
                                onChange={onChange}
                                min="0"
                                placeholder="0 = uncapped"
                                disabled={form.type === 'flat'}
                            />
                        </label>
                    </div>

                    <div className="promo-row">
                        <label className="flex-col promo-field">
                            <span className="label">Usage limit</span>
                            <input
                                className="field"
                                type="number"
                                name="usageLimit"
                                value={form.usageLimit}
                                onChange={onChange}
                                min="0"
                                placeholder="0 = unlimited"
                            />
                        </label>

                        <label className="flex-col promo-field">
                            <span className="label">Expires on</span>
                            <input
                                className="field"
                                type="date"
                                name="expiresAt"
                                value={form.expiresAt}
                                onChange={onChange}
                            />
                        </label>
                    </div>

                    <button type="submit" className="btn btn-primary" disabled={submitting}>
                        {submitting ? 'Creating...' : 'Create code'}
                    </button>
                </form>

                <div className="promo-list card">
                    <h2 className="promo-form-title promo-list-title">Existing codes</h2>

                    {loading ? (
                        <div className="promo-loading">
                            {Array.from({ length: 3 }, (_, index) => (
                                <div className="skeleton promo-skeleton" key={index} />
                            ))}
                        </div>
                    ) : promos.length === 0 ? (
                        <div className="empty-state">
                            <span className="empty-emoji">🎟️</span>
                            <h3>No promo codes yet</h3>
                            <p>Create one on the left, or run the seed script in Backend.</p>
                        </div>
                    ) : (
                        <ul className="promo-items">
                            {promos.map((promo) => (
                                <li className="promo-item" key={promo._id}>
                                    <div className="promo-item-main">
                                        <div className="promo-item-head">
                                            <code className="promo-code">{promo.code}</code>
                                            <span
                                                className={`badge ${
                                                    promo.active ? 'badge-success' : 'badge-muted'
                                                }`}
                                            >
                                                {promo.active ? 'Active' : 'Inactive'}
                                            </span>
                                        </div>

                                        <p className="promo-item-desc">{describe(promo)}</p>

                                        <p className="promo-item-meta">
                                            {promo.minOrder > 0
                                                ? `Min order ₹${promo.minOrder}`
                                                : 'No minimum'}{' '}
                                            · {formatDate(promo.expiresAt)} · used{' '}
                                            {promo.usedCount}
                                            {promo.usageLimit > 0 ? `/${promo.usageLimit}` : ''}
                                        </p>
                                    </div>

                                    <div className="promo-item-actions">
                                        <button
                                            type="button"
                                            className="btn btn-ghost btn-sm"
                                            onClick={() => toggle(promo)}
                                            disabled={busyId === promo._id}
                                        >
                                            {promo.active ? 'Deactivate' : 'Activate'}
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-danger btn-sm"
                                            onClick={() => remove(promo)}
                                            disabled={busyId === promo._id}
                                        >
                                            Delete
                                        </button>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </div>
        </div>
    );
};

export default Promos;
