import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { Button, Field } from '../components/Field';
import { listCouncils } from '../lib/api';

const ADMIN_TOKEN_KEY = 'adminToken';

export default function AdminList() {
  const [adminToken, setAdminToken] = useState(localStorage.getItem(ADMIN_TOKEN_KEY) || '');
  const [councils, setCouncils] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const data = await listCouncils(adminToken || undefined);
      setCouncils(data.councils);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function handleTokenChange(value: string) {
    setAdminToken(value);
    if (value) {
      localStorage.setItem(ADMIN_TOKEN_KEY, value);
    } else {
      localStorage.removeItem(ADMIN_TOKEN_KEY);
    }
  }

  return (
    <div className="page">
      <header className="page__header">
        <h1>Facilitator Dashboard</h1>
        <p>Review active councils and jump into a live control panel.</p>
      </header>

      <section className="panel">
        <Field label="Admin Token (optional)">
          <input
            value={adminToken}
            onChange={(event) => handleTokenChange(event.target.value)}
            placeholder="Bearer token for admin access"
          />
        </Field>
        {error ? <p className="error">{error}</p> : null}
        <Button variant="ghost" onClick={load} disabled={loading}>
          {loading ? 'Loading...' : 'Refresh List'}
        </Button>
      </section>

      <section className="panel">
        <h3>Recent Councils</h3>
        <div className="admin-list">
          {councils.map((council) => (
            <Link key={council.id} href={`/admin/${council.id}`}>
              <a className="admin-row">
                <div>
                  <strong>{council.question}</strong>
                  <div className="muted">{council.id}</div>
                </div>
                <div className="admin-row__meta">
                  <span className={`pill pill--${council.status}`}>{council.status}</span>
                  <span>{council.playerCount} players</span>
                  <span>{council.responseCount} responses</span>
                </div>
              </a>
            </Link>
          ))}
          {councils.length === 0 && !loading ? <p className="muted">No councils yet.</p> : null}
        </div>
      </section>
    </div>
  );
}
