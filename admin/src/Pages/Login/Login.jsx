import { useState } from 'react';
import { toast } from 'react-toastify';
import './Login.css';
import { assets } from '../../assets/assets';
import { errorMessage } from '../../api/client';
import useAuth from '../../hooks/useAuth';

const Login = () => {
    const { login } = useAuth();
    const [data, setData] = useState({ email: '', password: '' });
    const [submitting, setSubmitting] = useState(false);

    const onChange = (event) => {
        const { name, value } = event.target;
        setData((current) => ({ ...current, [name]: value }));
    };

    const onSubmit = async (event) => {
        event.preventDefault();
        setSubmitting(true);
        try {
            const user = await login(data.email, data.password);
            toast.success(`Welcome, ${user?.name ?? 'admin'}`);
        } catch (error) {
            toast.error(errorMessage(error, 'Could not sign you in'));
            setSubmitting(false);
        }
    };

    return (
        <div className="login-page">
            <form className="login-card fade-in" onSubmit={onSubmit}>
                <img src={assets.logo} alt="Tomato" className="login-logo" />

                <div className="login-heading">
                    <h1>Admin sign in</h1>
                    <p>This panel is restricted to accounts with the admin role.</p>
                </div>

                <label className="flex-col login-field">
                    <span className="label">Email</span>
                    <input
                        className="field"
                        type="email"
                        name="email"
                        value={data.email}
                        onChange={onChange}
                        placeholder="admin@example.com"
                        autoComplete="username"
                        required
                    />
                </label>

                <label className="flex-col login-field">
                    <span className="label">Password</span>
                    <input
                        className="field"
                        type="password"
                        name="password"
                        value={data.password}
                        onChange={onChange}
                        placeholder="Your password"
                        autoComplete="current-password"
                        required
                    />
                </label>

                <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
                    {submitting ? 'Signing in...' : 'Sign in'}
                </button>

                <p className="login-hint">
                    No admin account yet? Run <code>npm run seed:admin</code> in the Backend
                    folder.
                </p>
            </form>
        </div>
    );
};

export default Login;
