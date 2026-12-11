import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import './AddressBook.css';
import { api, errorMessage } from '../../api/client';
import { EMPTY_ADDRESS } from './emptyAddress';

const FIELDS = [
    { name: 'firstName', placeholder: 'First name', autoComplete: 'given-name', half: true },
    { name: 'lastName', placeholder: 'Last name', autoComplete: 'family-name', half: true },
    { name: 'email', placeholder: 'Email address', autoComplete: 'email', type: 'email' },
    { name: 'street', placeholder: 'Street', autoComplete: 'street-address' },
    { name: 'city', placeholder: 'City', autoComplete: 'address-level2', half: true },
    { name: 'state', placeholder: 'State', autoComplete: 'address-level1', half: true },
    { name: 'zipCode', placeholder: 'Zip code', autoComplete: 'postal-code', half: true },
    { name: 'country', placeholder: 'Country', autoComplete: 'country-name', half: true },
    { name: 'phone', placeholder: 'Phone', autoComplete: 'tel', type: 'tel' },
];

const summarise = (address) =>
    [address.street, address.city, address.state, address.zipCode, address.country]
        .filter(Boolean)
        .join(', ');

/**
 * Saved addresses, managed where they are used.
 *
 * The parent owns which address is selected and the draft for a new one; this
 * component owns the list and the server round-trips. Every endpoint is scoped
 * to the signed-in account, so there is no address id to guard here.
 */
const AddressBook = ({ selectedId, onSelect, draft, onDraftChange }) => {
    const [addresses, setAddresses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [editingId, setEditingId] = useState(null);
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        try {
            const { data } = await api.get('/api/user/addresses');
            setAddresses(data.data ?? []);
            return data.data ?? [];
        } catch (error) {
            if (error.response?.status !== 401) {
                toast.error(errorMessage(error, 'Could not load your saved addresses'));
            }
            return [];
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        load().then((list) => {
            // Pre-selects the default so checkout is one click for a returning
            // customer; a cleared selection means "use a new address".
            const preferred = list.find((address) => address.isDefault) ?? list[0];
            if (preferred) onSelect(preferred._id);
        });
    }, [load, onSelect]);

    const act = async (route, body, successMessage) => {
        setBusy(true);
        try {
            const { data } = await api.post(`/api/user/addresses/${route}`, body);
            setAddresses(data.data ?? []);
            toast.success(successMessage ?? data.message);
            return data.data ?? [];
        } catch (error) {
            toast.error(errorMessage(error, 'Could not update your addresses'));
            return null;
        } finally {
            setBusy(false);
        }
    };

    const saveNew = async () => {
        const list = await act('add', { address: draft, label: draft.label ?? '' }, 'Address saved');
        if (!list) return;
        // Select whatever was just added, which is the last entry.
        onSelect(list[list.length - 1]._id);
        onDraftChange(EMPTY_ADDRESS);
    };

    const saveEdit = async (addressId, values) => {
        const list = await act('update', { addressId, address: values }, 'Address updated');
        if (list) setEditingId(null);
    };

    const remove = async (address) => {
        if (!window.confirm(`Delete the address at ${summarise(address)}?`)) return;
        const list = await act('remove', { addressId: address._id }, 'Address removed');
        if (!list) return;
        if (selectedId === address._id) {
            onSelect(list.find((entry) => entry.isDefault)?._id ?? list[0]?._id ?? null);
        }
    };

    if (loading) return <div className="skeleton address-skeleton" />;

    return (
        <div className="address-book">
            {addresses.length > 0 && (
                <ul className="address-list">
                    {addresses.map((address) =>
                        editingId === address._id ? (
                            <li className="address-card is-editing" key={address._id}>
                                <AddressFields
                                    values={address}
                                    onSubmit={(values) => saveEdit(address._id, values)}
                                    onCancel={() => setEditingId(null)}
                                    busy={busy}
                                    submitLabel="Save address"
                                />
                            </li>
                        ) : (
                            <li key={address._id}>
                                <label
                                    className={`address-card ${
                                        selectedId === address._id ? 'is-selected' : ''
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="savedAddress"
                                        checked={selectedId === address._id}
                                        onChange={() => onSelect(address._id)}
                                    />
                                    <span className="address-card-body">
                                        <span className="address-card-head">
                                            <strong>
                                                {address.firstName} {address.lastName}
                                            </strong>
                                            {address.label && (
                                                <span className="badge badge-muted">
                                                    {address.label}
                                                </span>
                                            )}
                                            {address.isDefault && (
                                                <span className="badge badge-success">Default</span>
                                            )}
                                        </span>
                                        <span className="address-card-lines">
                                            {summarise(address)}
                                        </span>
                                        <span className="address-card-lines muted">
                                            {address.phone}
                                        </span>
                                    </span>
                                </label>

                                <div className="address-card-actions">
                                    <button type="button" onClick={() => setEditingId(address._id)} disabled={busy}>
                                        Edit
                                    </button>
                                    {!address.isDefault && (
                                        <button
                                            type="button"
                                            onClick={() => act('default', { addressId: address._id })}
                                            disabled={busy}
                                        >
                                            Set default
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        className="danger"
                                        onClick={() => remove(address)}
                                        disabled={busy}
                                    >
                                        Delete
                                    </button>
                                </div>
                            </li>
                        )
                    )}
                </ul>
            )}

            <label className={`address-card address-new ${selectedId === null ? 'is-selected' : ''}`}>
                <input
                    type="radio"
                    name="savedAddress"
                    checked={selectedId === null}
                    onChange={() => onSelect(null)}
                />
                <span>
                    <strong>Use a new address</strong>
                </span>
            </label>

            {selectedId === null && (
                <div className="address-new-form">
                    <AddressFields
                        values={draft}
                        onChange={onDraftChange}
                        onSubmit={saveNew}
                        busy={busy}
                        submitLabel="Save for next time"
                        inline
                    />
                </div>
            )}
        </div>
    );
};

/**
 * The address form. Controlled by the parent when `onChange` is given (the
 * checkout draft), self-contained otherwise (editing a saved address).
 */
const AddressFields = ({ values, onChange, onSubmit, onCancel, busy, submitLabel, inline }) => {
    const [local, setLocal] = useState(values);
    const current = onChange ? values : local;

    const setField = (name, value) => {
        const next = { ...current, [name]: value };
        if (onChange) onChange(next);
        else setLocal(next);
    };

    return (
        <div className="address-fields">
            {FIELDS.map((field) => (
                <input
                    key={field.name}
                    className={`field ${field.half ? 'half' : ''}`}
                    type={field.type ?? 'text'}
                    name={field.name}
                    placeholder={field.placeholder}
                    autoComplete={field.autoComplete}
                    value={current[field.name] ?? ''}
                    onChange={(event) => setField(field.name, event.target.value)}
                    /* Required only in the checkout draft: a saved-address edit
                       posts to an endpoint that validates the whole address. */
                    required={Boolean(inline)}
                />
            ))}
            <input
                className="field"
                type="text"
                placeholder="Label (optional, e.g. Home)"
                value={current.label ?? ''}
                onChange={(event) => setField('label', event.target.value)}
            />

            <div className="address-fields-actions">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => onSubmit(current)} disabled={busy}>
                    {submitLabel}
                </button>
                {onCancel && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel} disabled={busy}>
                        Cancel
                    </button>
                )}
            </div>
        </div>
    );
};

export default AddressBook;
