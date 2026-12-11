import { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import './ForgotPassword.css';
import { api, errorMessage } from '../../api/client';

/**
 * Asks for a reset link.
 *
 * The server answers the same way whether or not the address has an account,
 * so this page shows one confirmation either way -- saying "no such account"
 * would hand an attacker a list of who is registered.
 */
const ForgotPassword = () => {
    const [email, setEmail] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [sent, setSent] = useState(false);

    const onSubmit = async (event) => {
        event.preventDefault();
        setSubmitting(true);

        try {
            const { data } = await api.post('/api/user/forgot-password', { email });
            setSent(true);
            toast.success(data.message);
        } catch (error) {
            toast.error(errorMessage(error, 'Could not send a reset link'));
        } finally {
            setSubmitting(false);
        }
    };

    if (sent) {
        return (
            <div className="auth-page">
                <div className="auth-card card">
                    <div className="auth-icon">✉️</div>
                    <h1>Check your email</h1>
                    <p className="muted">
                        If <strong>{email}</strong> has an account, a reset link is on its way. The
                        link works once and expires in 30 minutes.
                    </p>
                    <Link to="/" className="btn btn-primary btn-block">
                        Back to the menu
                    </Link>
                    <button type="button" className="auth-link" onClick={() => setSent(false)}>
                        Use a different email
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="auth-page">
            <form className="auth-card card" onSubmit={onSubmit}>
                <h1>Forgot your password?</h1>
                <p className="muted">
                    Enter the email on your account and we will send you a link to choose a new
                    password.
                </p>

                <input
                    className="field"
                    type="email"
                    placeholder="Your email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    autoComplete="email"
                    required
                />

                <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
                    {submitting ? 'Sending...' : 'Send reset link'}
                </button>

                <Link to="/" className="auth-link">
                    Back to the menu
                </Link>
            </form>
        </div>
    );
};

export default ForgotPassword;
