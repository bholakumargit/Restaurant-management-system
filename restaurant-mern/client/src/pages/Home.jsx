import axios from 'axios';
import { useCallback, useEffect, useState } from 'react';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
});

export default function Home() {
  const [health, setHealth] = useState({
    loading: true,
    data: null,
    error: null,
  });

  const fetchHealth = useCallback(async (signal) => {
    setHealth((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const response = await api.get('/health', { signal });
      setHealth({ loading: false, data: response.data, error: null });
    } catch (error) {
      if (axios.isCancel(error)) return;
      setHealth({
        loading: false,
        data: null,
        error: error.response?.data?.error || error.message || 'Unable to reach API',
      });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchHealth(controller.signal);
    return () => controller.abort();
  }, [fetchHealth]);

  return (
    <main className="page">
      <section className="card">
        <h1>Restaurant MERN</h1>
        <p className="subtitle">System health status from the backend API</p>

        <div className="status-box">
          <div className="row">
            <span>API Status</span>
            {health.loading ? (
              <span className="badge badge-warn">checking...</span>
            ) : health.error ? (
              <span className="badge badge-error">error</span>
            ) : (
              <span className="badge badge-ok">{health.data?.status || 'ok'}</span>
            )}
          </div>

          <div className="row">
            <span>Database</span>
            <span>{health.loading ? 'checking...' : health.data?.database || 'unknown'}</span>
          </div>

          <div className="row">
            <span>Service</span>
            <span>{health.data?.service || 'restaurant-mern-api'}</span>
          </div>

          {health.data?.timestamp && (
            <div className="row">
              <span>Checked At</span>
              <span>{new Date(health.data.timestamp).toLocaleTimeString()}</span>
            </div>
          )}

          {health.error && <p className="error-msg">{health.error}</p>}
        </div>

        <button
          type="button"
          className="refresh-btn"
          onClick={() => fetchHealth()}
          disabled={health.loading}
        >
          {health.loading ? 'Checking...' : 'Refresh Status'}
        </button>
      </section>
    </main>
  );
}
