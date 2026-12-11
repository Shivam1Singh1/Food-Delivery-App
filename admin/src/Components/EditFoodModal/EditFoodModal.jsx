import { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import './EditFoodModal.css';
import { api, errorMessage, imageUrl } from '../../api/client';
import useConfig from '../../hooks/useConfig';

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

/**
 * Edits one dish through POST /api/food/update.
 *
 * The image is optional: leaving it alone sends no file, and the server keeps
 * the existing one. Everything is sent as multipart because that is the only
 * way to carry a file, which is also why isAvailable is sent as the string
 * "true"/"false" -- the server parses it strictly.
 */
const EditFoodModal = ({ food, onClose, onSaved }) => {
    const { categories } = useConfig();

    const [form, setForm] = useState({
        name: food.name,
        description: food.description,
        price: String(food.price),
        category: food.category,
        isAvailable: food.isAvailable !== false,
    });
    const [imageFile, setImageFile] = useState(null);
    const [preview, setPreview] = useState(null);
    const [saving, setSaving] = useState(false);

    // Object URLs have to be released or each pick leaks one.
    useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

    useEffect(() => {
        const onKeyDown = (event) => event.key === 'Escape' && onClose();
        document.addEventListener('keydown', onKeyDown);
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKeyDown);
            document.body.style.overflow = '';
        };
    }, [onClose]);

    const onChange = (event) => {
        const { name, value, type, checked } = event.target;
        setForm((current) => ({ ...current, [name]: type === 'checkbox' ? checked : value }));
    };

    const onImageChange = (event) => {
        const file = event.target.files?.[0];
        if (!file) return;

        if (!file.type.startsWith('image/')) {
            toast.error('Please choose an image file');
            return;
        }
        if (file.size > MAX_IMAGE_BYTES) {
            toast.error('That image is larger than 4 MB');
            return;
        }

        if (preview) URL.revokeObjectURL(preview);
        setPreview(URL.createObjectURL(file));
        setImageFile(file);
    };

    const onSubmit = async (event) => {
        event.preventDefault();

        if (!form.name.trim() || !form.description.trim()) {
            toast.error('Name and description cannot be empty');
            return;
        }
        if (!(Number(form.price) > 0)) {
            toast.error('Price must be greater than zero');
            return;
        }

        const payload = new FormData();
        payload.append('id', food._id);
        payload.append('name', form.name.trim());
        payload.append('description', form.description.trim());
        payload.append('price', Number(form.price));
        payload.append('category', form.category);
        payload.append('isAvailable', String(form.isAvailable));
        if (imageFile) payload.append('image', imageFile);

        setSaving(true);
        try {
            const { data } = await api.post('/api/food/update', payload);
            toast.success(data.message ?? 'Dish updated');
            onSaved(data.data);
        } catch (error) {
            toast.error(errorMessage(error, 'Could not save that dish'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <div
            className="edit-modal"
            onClick={(event) => event.target === event.currentTarget && onClose()}
            role="presentation"
        >
            <form
                className="edit-modal-card card fade-in"
                onSubmit={onSubmit}
                role="dialog"
                aria-modal="true"
                aria-labelledby="edit-food-title"
            >
                <div className="edit-modal-head">
                    <h2 id="edit-food-title">Edit dish</h2>
                    <button type="button" className="edit-modal-close" onClick={onClose} aria-label="Close">
                        ✕
                    </button>
                </div>

                <div className="edit-modal-body">
                    <div className="edit-image">
                        <p className="label">Image</p>
                        <label htmlFor="edit-image-input" className="edit-image-label">
                            <img src={preview ?? imageUrl(food.image)} alt="" />
                            <span>{imageFile ? 'New image selected' : 'Click to replace'}</span>
                        </label>
                        <input
                            id="edit-image-input"
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/avif"
                            onChange={onImageChange}
                            hidden
                        />
                        <span className="edit-hint">Optional. PNG, JPEG, WebP or AVIF, up to 4 MB.</span>
                    </div>

                    <label className="flex-col edit-field">
                        <span className="label">Name</span>
                        <input className="field" name="name" value={form.name} onChange={onChange} required />
                    </label>

                    <label className="flex-col edit-field">
                        <span className="label">Description</span>
                        <textarea
                            className="field"
                            name="description"
                            rows="4"
                            value={form.description}
                            onChange={onChange}
                            required
                        />
                    </label>

                    <div className="edit-row">
                        <label className="flex-col edit-field">
                            <span className="label">Category</span>
                            <select className="select" name="category" value={form.category} onChange={onChange}>
                                {/* A dish whose category is no longer offered keeps
                                    its value in the list rather than silently
                                    jumping to the first option. */}
                                {!categories.includes(form.category) && (
                                    <option value={form.category}>{form.category}</option>
                                )}
                                {categories.map((category) => (
                                    <option value={category} key={category}>
                                        {category}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <label className="flex-col edit-field">
                            <span className="label">Price (₹)</span>
                            <input
                                className="field"
                                type="number"
                                name="price"
                                min="1"
                                step="1"
                                value={form.price}
                                onChange={onChange}
                                required
                            />
                        </label>
                    </div>

                    <label className="edit-availability">
                        <input
                            type="checkbox"
                            name="isAvailable"
                            checked={form.isAvailable}
                            onChange={onChange}
                        />
                        <span>
                            <strong>Available to order</strong>
                            <em>
                                Unchecked keeps the dish on the storefront, marked out of stock,
                                and blocks it at the cart and checkout.
                            </em>
                        </span>
                    </label>
                </div>

                <div className="edit-modal-actions">
                    <button type="submit" className="btn btn-primary" disabled={saving}>
                        {saving ? 'Saving...' : 'Save changes'}
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
                        Cancel
                    </button>
                </div>
            </form>
        </div>
    );
};

export default EditFoodModal;
