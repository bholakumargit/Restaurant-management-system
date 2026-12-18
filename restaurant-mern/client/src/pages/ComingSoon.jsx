import { Construction } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { NAV } from '../config/navigation.js';

export default function ComingSoon() {
  const location = useLocation();
  const current = NAV.find((item) => item.path === location.pathname);

  return (
    <section className="panel coming-soon">
      <span className="coming-icon">
        <Construction size={28} />
      </span>
      <h2>{current?.label || 'Module'} Coming Soon</h2>
      <p className="muted">
        The backend API for this section is ready. The interactive UI is being wired next.
      </p>
    </section>
  );
}
