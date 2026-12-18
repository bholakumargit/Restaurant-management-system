import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from '../api.js';

export default function usePolling(fetcher, intervalSeconds = 10, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState(null);

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);

  const reload = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    try {
      const result = await fetcherRef.current();
      if (!mountedRef.current || seq !== requestSeqRef.current) return;
      setData(result);
      setError('');
      setUpdatedAt(new Date());
    } catch (err) {
      if (!mountedRef.current || seq !== requestSeqRef.current) return;
      setError(errorMessage(err));
    } finally {
      if (mountedRef.current && seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    setData(null);
    setError('');
    setLoading(true);
    reload();

    const intervalMs = Math.max(1000, intervalSeconds * 1000);
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        reload();
      }
    }, intervalMs);

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        reload();
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      mountedRef.current = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intervalSeconds, reload, ...deps]);

  return { data, error, loading, updatedAt, reload };
}
