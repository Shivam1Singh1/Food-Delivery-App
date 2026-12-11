import { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import './Add.css';
import { assets } from '../../assets/assets';
import { api, errorMessage } from '../../api/client';
import useConfig from '../../hooks/useConfig';

// category is blank until either the customer picks one or the category list
// arrives from /api/config, which `selectedCategory` below resolves.
const EMPTY = { name: '', description: '', price: '', category: '' };
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

const Add = () => {
    const { categories } = useConfig();
    const [preview, setPreview] = useState(null);
    const [imageFile, setImageFile] = useState(null);
    const [data, setData] = useState(EMPTY);
    const [submitting, setSubmitting] = useState(false);

    /*
     * Derived rather than copied into state by an effect: the select shows the
     * first server category until something else is chosen.
     */
    const selectedCategory = data.category || categories[0] || '';

    // An object URL has to be released or the page leaks it on every pick.
    useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

    const onChangeHandler = (event) => {
        const { name, value } = event.target;
        setData((current) => ({ ...current, [name]: value }));
    };

    const onImageChangeHandler = (event) => {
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

    const reset = () => {
        setData(EMPTY);
        if (preview) URL.revokeObjectURL(preview);
        setPreview(null);
        setImageFile(null);
    };

    const onSubmitHandler = async (event) => {
        event.preventDefault();

        if (!imageFile) {
            toast.error('An image is required');
            return;
        }
        if (Number(data.price) <= 0) {
            toast.error('Price must be greater than zero');
            return;
        }
        if (!selectedCategory) {
            toast.error('Pick a category');
            return;
        }

        const formData = new FormData();
        formData.append('name', data.name);
        formData.append('description', data.description);
        formData.append('price', Number(data.price));
        formData.append('category', selectedCategory);
        formData.append('image', imageFile);

        setSubmitting(true);
        try {
            // The auth header is attached by the api client; this endpoint is
            // admin-only now, so an unauthenticated call would be rejected.
            await api.post('/api/food/add', formData);
            toast.success('Product added');
            reset();
        } catch (error) {
            toast.error(errorMessage(error, 'Could not add that product'));
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="add">
            <div className="page-head">
                <div>
                    <h1 className="page-title">Add a dish</h1>
                    <p className="page-subtitle">It appears on the storefront immediately.</p>
                </div>
            </div>

            <form className="add-form card" onSubmit={onSubmitHandler}>
                <div className="add-img-upload flex-col">
                    <p className="label">Product image</p>
                    <label htmlFor="image" className="add-img-label">
                        <img src={preview ?? assets.upload_area} alt="" />
                        <span>{preview ? 'Change image' : 'Click to upload'}</span>
                    </label>
                    <input
                        onChange={onImageChangeHandler}
                        type="file"
                        id="image"
                        accept="image/png,image/jpeg,image/webp,image/avif"
                        hidden
                    />
                    <span className="add-hint">PNG, JPEG, WebP or AVIF. Up to 4 MB.</span>
                </div>

                <div className="add-product-name flex-col">
                    <p className="label">Product name</p>
                    <input
                        className="field"
                        onChange={onChangeHandler}
                        value={data.name}
                        type="text"
                        name="name"
                        placeholder="e.g. Greek Salad"
                        required
                    />
                </div>

                <div className="add-product-description flex-col">
                    <p className="label">Product description</p>
                    <textarea
                        className="field"
                        onChange={onChangeHandler}
                        value={data.description}
                        name="description"
                        placeholder="What makes this dish good?"
                        rows="5"
                        required
                    />
                </div>

                <div className="add-category-price">
                    <div className="flex-col">
                        <p className="label">Category</p>
                        <select
                            className="select"
                            onChange={onChangeHandler}
                            name="category"
                            value={selectedCategory}
                        >
                            {categories.map((category) => (
                                <option value={category} key={category}>
                                    {category}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="flex-col">
                        <p className="label">Price (₹)</p>
                        <input
                            className="field"
                            onChange={onChangeHandler}
                            value={data.price}
                            type="number"
                            name="price"
                            min="1"
                            step="1"
                            placeholder="100"
                            required
                        />
                    </div>
                </div>

                <div className="add-actions">
                    <button type="submit" className="btn btn-primary" disabled={submitting}>
                        {submitting ? 'Adding...' : 'Add product'}
                    </button>
                    <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={reset}
                        disabled={submitting}
                    >
                        Clear
                    </button>
                </div>
            </form>
        </div>
    );
};

export default Add;
