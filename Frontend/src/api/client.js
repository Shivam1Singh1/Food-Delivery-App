import axios from 'axios';

export const API_URL = (
    import.meta.env.VITE_BACKEND_URL ?? 'http://localhost:4000'
).replace(/\/$/, '');

export const TOKEN_KEY = 'token';

export const api = axios.create({
    baseURL: API_URL,
    timeout: 20000,
});

/** Attaches the stored JWT to every request. */
api.interceptors.request.use((requestConfig) => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (token) {
        requestConfig.headers.Authorization = `Bearer ${token}`;
    }
    return requestConfig;
});

/** Callback invoked when the API reports the session is no longer valid. */
let onUnauthorized = () => {};
export const setUnauthorizedHandler = (handler) => {
    onUnauthorized = handler;
};

api.interceptors.response.use(
    (response) => response,
    (error) => {
        if (error.response?.status === 401 && localStorage.getItem(TOKEN_KEY)) {
            onUnauthorized();
        }
        return Promise.reject(error);
    }
);

/** Turns any axios failure into a message worth showing a human. */
export const errorMessage = (error, fallback = 'Something went wrong') => {
    if (error.code === 'ECONNABORTED') return 'The server took too long to respond';
    if (error.code === 'ERR_NETWORK') return 'Cannot reach the server. Is the backend running?';
    return error.response?.data?.message ?? error.message ?? fallback;
};

/** Builds a full URL for an image filename stored on the API. */
export const imageUrl = (filename) => `${API_URL}/images/${filename}`;
