import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import './Verify.css';
import { api, errorMessage } from '../../api/client';
import useStore from '../../hooks/useStore';

const Verify = () => {
    const [searchParams] = useSearchParams();
    const orderId = searchParams.get('orderId');
    const cancelled = searchParams.get('cancelled') === 'true';

    const { clearCart } = useStore();
    const navigate = useNavigate();

    // A missing orderId is known at first render, so it is the initial state
    // rather than something an effect has to correct.
    const [state, setState] = useState(() => (orderId ? 'checking' : 'error'));
    // StrictMode mounts effects twice in development; this keeps the POST single.
    const ranRef = useRef(false);

    useEffect(() => {
        if (ranRef.current || !orderId) return;
        ranRef.current = true;

        (async () => {
            try {
                /*
                 * The server asks Stripe whether this session was actually paid.
                 * The old flow passed `success=true` straight from the query
                 * string, so anyone could mark an order paid by visiting a URL.
                 */
                const { data } = await api.post('/api/order/verify', { orderId });

                if (data.paid) {
                    setState('paid');
                    clearCart();
                    toast.success('Payment confirmed');
                    setTimeout(() => navigate('/myorders', { replace: true }), 1400);
                } else {
                    setState('unpaid');
                }
            } catch (error) {
                setState('error');
                toast.error(errorMessage(error, 'Could not verify your payment'));
            }
        })();
    }, [orderId, clearCart, navigate]);

    if (state === 'checking') {
        return (
            <div className="verify">
                <div className="spinner" />
                <p className="verify-text">
                    {cancelled ? 'Checking your payment...' : 'Confirming your payment...'}
                </p>
                <p className="muted verify-sub">Please do not close this page.</p>
            </div>
        );
    }

    if (state === 'paid') {
        return (
            <div className="verify">
                <div className="verify-icon success">✓</div>
                <h2>Payment confirmed</h2>
                <p className="muted">Taking you to your orders...</p>
            </div>
        );
    }

    return (
        <div className="verify">
            <div className="verify-icon failed">!</div>
            <h2>{state === 'unpaid' ? 'Payment not completed' : 'Could not verify payment'}</h2>
            <p className="muted verify-sub">
                {state === 'unpaid'
                    ? 'Your cart has been kept, so you can try checking out again.'
                    : 'If you were charged, your order will still appear under My Orders shortly.'}
            </p>
            <div className="verify-actions">
                <Link to="/cart" className="btn btn-primary">
                    Back to cart
                </Link>
                <Link to="/myorders" className="btn btn-ghost">
                    View my orders
                </Link>
            </div>
        </div>
    );
};

export default Verify;
