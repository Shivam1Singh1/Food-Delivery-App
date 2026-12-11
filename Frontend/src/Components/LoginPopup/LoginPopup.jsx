import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import './LoginPopup.css';
import { assets } from '../../assets/assets';
import { api, errorMessage } from '../../api/client';
import useStore from '../../hooks/useStore';

const LoginPopup = ({ setShowLogin }) => {
    const { setToken, setUser } = useStore();
    const navigate = useNavigate();
    const [mode, setMode] = useState('Login');
    const [submitting, setSubmitting] = useState(false);
    const [data, setData] = useState({ name: '', email: '', password: '' });

    const isSignUp = mode === 'Sign Up';

    // Escape should close a modal, and the page behind it should not scroll.
    useEffect(() => {
        const onKeyDown = (event) => event.key === 'Escape' && setShowLogin(false);
        document.addEventListener('keydown', onKeyDown);
        document.body.style.overflow = 'hidden';

        return () => {
            document.removeEventListener('keydown', onKeyDown);
            document.body.style.overflow = '';
        };
    }, [setShowLogin]);

    const onChangeHandler = (event) => {
        const { name, value } = event.target;
        setData((current) => ({ ...current, [name]: value }));
    };

    const onSubmit = async (event) => {
        event.preventDefault();

        if (isSignUp && data.password.length < 8) {
            toast.error('Password must be at least 8 characters');
            return;
        }

        setSubmitting(true);
        try {
            const endpoint = isSignUp ? '/api/user/register' : '/api/user/login';
            const payload = isSignUp
                ? data
                : { email: data.email, password: data.password };

            const response = await api.post(endpoint, payload);

            // One storage key only. The old build wrote "Token" here and read
            // "token" everywhere else.
            setToken(response.data.token);
            setUser(response.data.user ?? null);

            toast.success(isSignUp ? 'Account created' : `Welcome back${response.data.user?.name ? `, ${response.data.user.name.split(' ')[0]}` : ''}`);
            setShowLogin(false);
        } catch (error) {
            toast.error(errorMessage(error, 'Could not sign you in'));
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div
            className="login-popup"
            onClick={(event) => event.target === event.currentTarget && setShowLogin(false)}
            role="presentation"
        >
            <form
                onSubmit={onSubmit}
                className="login-popup-container fade-in"
                role="dialog"
                aria-modal="true"
                aria-labelledby="login-title"
            >
                <div className="login-popup-title">
                    <h2 id="login-title">{mode}</h2>
                    <button
                        type="button"
                        className="login-close"
                        onClick={() => setShowLogin(false)}
                        aria-label="Close"
                    >
                        <img src={assets.cross_icon} alt="" />
                    </button>
                </div>

                <div className="login-popup-inputs">
                    {isSignUp && (
                        <input
                            className="field"
                            name="name"
                            onChange={onChangeHandler}
                            value={data.name}
                            type="text"
                            placeholder="Your name"
                            autoComplete="name"
                            required
                        />
                    )}
                    <input
                        className="field"
                        name="email"
                        onChange={onChangeHandler}
                        value={data.email}
                        type="email"
                        placeholder="Your email"
                        autoComplete="email"
                        required
                    />
                    <input
                        className="field"
                        name="password"
                        onChange={onChangeHandler}
                        value={data.password}
                        type="password"
                        placeholder="Password"
                        autoComplete={isSignUp ? 'new-password' : 'current-password'}
                        minLength={isSignUp ? 8 : undefined}
                        required
                    />
                    {isSignUp && (
                        <span className="login-hint">At least 8 characters.</span>
                    )}
                </div>

                <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
                    {submitting ? 'Please wait...' : isSignUp ? 'Create account' : 'Login'}
                </button>

                {!isSignUp && (
                    <button
                        type="button"
                        className="login-forgot"
                        onClick={() => {
                            // Closing first, so the dialog is not left over the page.
                            setShowLogin(false);
                            navigate('/forgot-password');
                        }}
                    >
                        Forgot your password?
                    </button>
                )}

                <label className="login-popup-condition">
                    <input type="checkbox" required />
                    <span>By continuing, I agree to the terms of use &amp; privacy policy.</span>
                </label>

                <p className="login-switch">
                    {isSignUp ? 'Already have an account?' : 'Create a new account?'}{' '}
                    <button type="button" onClick={() => setMode(isSignUp ? 'Login' : 'Sign Up')}>
                        {isSignUp ? 'Login here' : 'Click here'}
                    </button>
                </p>
            </form>
        </div>
    );
};

export default LoginPopup;
