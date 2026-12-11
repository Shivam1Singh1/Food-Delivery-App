import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import { api, setUnauthorizedHandler, TOKEN_KEY } from '../api/client';
import { AuthContext } from './authContext';

const AuthProvider = ({ children }) => {
    const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) ?? '');
    const [admin, setAdmin] = useState(null);
    // "checking" until a stored token has been confirmed with the server.
    const [status, setStatus] = useState(() =>
        localStorage.getItem(TOKEN_KEY) ? 'checking' : 'anonymous'
    );

    const logout = useCallback(({ notify = true } = {}) => {
        localStorage.removeItem(TOKEN_KEY);
        setToken('');
        setAdmin(null);
        setStatus('anonymous');
        if (notify) toast.info('Signed out');
    }, []);

    useEffect(() => {
        setUnauthorizedHandler(() => {
            logout({ notify: false });
            toast.error('Your admin session has ended, please sign in again');
        });
    }, [logout]);

    const login = useCallback(async (email, password) => {
        const { data } = await api.post('/api/user/admin/login', { email, password });
        localStorage.setItem(TOKEN_KEY, data.token);
        setToken(data.token);
        setAdmin(data.user ?? null);
        setStatus('authenticated');
        return data.user;
    }, []);

    /**
     * Revalidates a stored token on boot. Without this a tampered or expired
     * token would render the whole panel before the first request failed.
     */
    const verifyStoredToken = useCallback(async () => {
        try {
            const { data } = await api.get('/api/user/me');
            if (data.user?.role !== 'admin') {
                logout({ notify: false });
                return;
            }
            setAdmin(data.user);
            setStatus('authenticated');
        } catch {
            logout({ notify: false });
        }
    }, [logout]);

    useEffect(() => {
        if (status !== 'checking') return;
        // eslint-disable-next-line react-hooks/set-state-in-effect
        verifyStoredToken();
    }, [status, verifyStoredToken]);

    const value = useMemo(
        () => ({ token, admin, status, login, logout }),
        [token, admin, status, login, logout]
    );

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export default AuthProvider;
