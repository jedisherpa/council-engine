import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { Button, Field } from '../components/Field';
import { getAdminCouncil, sendAdminControlAction } from '../lib/api';
import { connectWs } from '../lib/ws';

const ADMIN_TOKEN_KEY = 'adminToken';

export default function AdminGame(props: { councilId: string }) {
  const [, navigate] = useLocation();
  const [adminToken, setAdminToken] = useState(localStorage.getItem(ADMIN_TOKEN_KEY) || '');
  const [hostToken, setHostToken] = useState(
    localStorage.getItem(`hostToken:${props.councilId}`) || ''
  );
  const [state, setState] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    load();
  }, [props.councilId]);

  useEffect(() => {
    const ws = connectWs(`/ws/admin/${props.councilId}`, (message) => {
      if (message.type === 'state_update') {
        setState(message.payload);
      }
      if (message.type === 'state_refresh') {
        load();
      }
      if (message.type === 'deliberation_error') {
        setError(message.message);
      }
    });
    return () => ws.close();
  }, [props.councilId]);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const token = adminToken || hostToken || undefined;
      const data = await getAdminCouncil(props.councilId, token);
      setState(data);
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

  async function handleControl(action: 'force_start' | 'force_advance') {
    setError(null);
    try {
      const token = hostToken || adminToken || undefined;
      await sendAdminControlAction({ councilId: props.councilId, action, token });
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="page">
      <header className="page__header">
        <h1>Facilitator Controls</h1>
        <p>Live control panel for council {props.councilId}.</p>
      </header>

      <section className="panel">
        <Field label="Admin Token (optional)">
          <input
            value={adminToken}
            onChange={(event) => handleTokenChange(event.target.value)}
            placeholder="Bearer token for admin access"
          />
        </Field>
        <Field label="Host Token">
          <input
            value={hostToken}
            onChange={(event) => setHostToken(event.target.value)}
            placeholder="Host token for this council"
          />
        </Field>
        {error ? <p className="error">{error}</p> : null}
        <div className="button-row">
          <Button variant="ghost" onClick={() => navigate('/admin')}>
            Back to List
          </Button>
          <Button variant="ghost" onClick={load} disabled={loading}>
            {loading ? 'Loading...' : 'Refresh State'}
          </Button>
        </div>
      </section>

      <section className="panel">
        <h3>Controls</h3>
        <div className="button-row">
          <Button onClick={() => handleControl('force_start')}>Force Start Deliberation</Button>
          <Button variant="ghost" onClick={() => handleControl('force_advance')}>
            Force Advance Act
          </Button>
        </div>
      </section>

      <section className="panel">
        <h3>State Snapshot</h3>
        <pre className="code-block">{state ? JSON.stringify(state, null, 2) : 'No data loaded yet.'}</pre>
      </section>
    </div>
  );
}
