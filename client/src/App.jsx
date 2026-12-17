import { useEffect, useState } from 'react';
import './App.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

function App() {
  const [health, setHealth] = useState({
    loading: true,
    status: null,
    database: null,
    error: null,
  });

  useEffect(() => {
    const controller = new AbortController();

    async function checkApiHealth() {
      try {
        const response = await fetch(`${API_URL}/health`, {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const data = await response.json();
        setHealth({
          loading: false,
          status: data.status || 'ok',
          database: data.database || 'unknown',
          error: null,
        });
      } catch (err) {
        if (err.name === 'AbortError') return;
        setHealth({
          loading: false,
          status: 'unreachable',
          database: 'unknown',
          error: err.message,
        });
      }
    }

    checkApiHealth();
    return () => controller.abort();
  }, []);

  const apiBadgeClass = health.loading
    ? 'badge badge-warn'
    : health.error
      ? 'badge badge-error'
      : 'badge badge-ok';

  return (
    <main className="app-shell">
      <section className="status-card">
        <h1>Restaurant Management</h1>
        <p className="subtitle">Client and API workspace ready for development.</p>

        <div className="status-panel">
          <div className="status-row">
            <span>API Endpoint</span>
            <code>{API_URL}</code>
          </div>
          <div className="status-row">
            <span>Server Status</span>
            <span className={apiBadgeClass}>
              {health.loading ? 'checking...' : health.status}
            </span>
          </div>
          <div className="status-row">
            <span>Database</span>
            <span>{health.loading ? 'checking...' : health.database}</span>
          </div>
          {health.error && (
            <p className="error-text">
              Could not reach API ({health.error}). Start the server with <code>npm run dev</code> in <code>server/</code>.
            </p>
          )}
        </div>
      </section>
    </main>
  );
}

export default App;
