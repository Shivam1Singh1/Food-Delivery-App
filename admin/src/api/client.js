import axios from 'axios';

export const API_URL = (
    import.meta.env.VITE_BACKEND_URL ?? 'http://localhost:4000'
).replace(/\/$/, '');

export const TOKEN_KEY = 'adminToken';

export const api = axios.create({
    baseURL: API_URL,
    timeout: 20000,
});

api.interceptors.request.use((requestConfig) => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (token) {
        requestConfig.headers.Authorization = `Bearer ${token}`;
    }
    return requestConfig;
});

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (handler) => {
    onUnauthorized = handler;
};

api.interceptors.response.use(
    (response) => response,
    (error) => {
        // 403 matters as much as 401 here: it means the account is not an admin.
        if ([401, 403].includes(error.response?.status) && localStorage.getItem(TOKEN_KEY)) {
            onUnauthorized();
        }
        return Promise.reject(error);
    }
);

export const errorMessage = (error, fallback = 'Something went wrong') => {
    if (error.code === 'ECONNABORTED') return 'The server took too long to respond';
    if (error.code === 'ERR_NETWORK') return 'Cannot reach the server. Is the backend running?';
    return error.response?.data?.message ?? error.message ?? fallback;
};

export const imageUrl = (filename) => `${API_URL}/images/${filename}`;
