import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import '../ForgotPassword/ForgotPassword.css';
import { api, errorMessage } from '../../api/client';

const MIN_PASSWORD_LENGTH = 8;

/**
 * Chooses a new password using the token from the emailed link.
 *
 * A successful reset does not log the customer in: every token issued before
 * it has just been invalidated server-side, so the honest next step is the
 * login screen.
 */
const ResetPassword = () => {
    const [searchParams] = useSearchParams();
    const token = searchParams.get('token');

    const [password, setPassword] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const navigate = useNavigate();

    const onSubmit = async (event) => {
        event.preventDefault();

        if (password !== confirmation) {
            toast.error('Those passwords do not match');
            return;
        }

        setSubmitting(true);
        try {
            const { data } = await api.post('/api/user/reset-password', { token, password });
            toast.success(data.message);
            // Back to the storefront, where the login dialog is.
            navigate('/', { replace: true });
        } catch (error) {
            toast.error(errorMessage(error, 'Could not reset your password'), { duration: 6000 });
            setSubmitting(false);
        }
    };

    // A missing token is knowable before anything is typed.
    if (!token) {
        return (
            <div className="auth-page">
                <div className="auth-card card">
                    <div className="auth-icon">⚠️</div>
                    <h1>That link is incomplete</h1>
                    <p className="muted">
                        Open the link from your email again, or ask for a new one.
                    </p>
                    <Link to="/forgot-password" className="btn btn-primary btn-block">
                        Request a new link
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="auth-page">
            <form className="auth-card card" onSubmit={onSubmit}>
                <h1>Choose a new password</h1>
                <p className="muted">
                    Pick something at least {MIN_PASSWORD_LENGTH} characters long. You will be
                    signed out everywhere else.
                </p>

                <input
                    className="field"
                    type="password"
                    placeholder="New password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete="new-password"
                    minLength={MIN_PASSWORD_LENGTH}
                    required
                />
                <input
                    className="field"
                    type="password"
                    placeholder="Confirm new password"
                    value={confirmation}
                    onChange={(event) => setConfirmation(event.target.value)}
                    autoComplete="new-password"
                    minLength={MIN_PASSWORD_LENGTH}
                    required
                />

                <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
                    {submitting ? 'Saving...' : 'Change my password'}
                </button>

                <Link to="/forgot-password" className="auth-link">
                    Ask for a new link
                </Link>
            </form>
        </div>
    );
};

export default ResetPassword;
