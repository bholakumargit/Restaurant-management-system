import axios from 'axios';

export const TOKEN_KEY = 'rm_token';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const requestUrl = error.config?.url || '';

    if (status === 401 && !requestUrl.includes('/auth/login')) {
      localStorage.removeItem(TOKEN_KEY);
      if (window.location.pathname !== '/login') {
        window.location.assign('/login');
      }
    }

    return Promise.reject(error);
  }
);

export function errorMessage(err) {
  if (!err?.response) {
    return 'Cannot reach the server';
  }
  if (err.response.status === 429) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  return (
    err.response.data?.error ||
    err.response.data?.message ||
    err.message ||
    'Request failed'
  );
}

export default api;
