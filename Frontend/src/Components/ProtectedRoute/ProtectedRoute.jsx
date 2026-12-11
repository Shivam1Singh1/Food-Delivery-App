import { useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import useStore from '../../hooks/useStore';

/** Sends signed-out visitors home and opens the login dialog for them. */
const ProtectedRoute = ({ children, setShowLogin }) => {
    const { token } = useStore();

    useEffect(() => {
        if (!token) {
            toast.error('Please log in to continue');
            setShowLogin?.(true);
        }
    }, [token, setShowLogin]);

    if (!token) return <Navigate to="/" replace />;

    return children;
};

export default ProtectedRoute;
