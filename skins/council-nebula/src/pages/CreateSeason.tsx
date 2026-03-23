import { useEffect, useState } from 'react';
import { Field, Button } from '../components/Field';
import { createSeason, getStatus } from '../lib/api';

const PROVIDERS = [
  { value: 'morpheus', label: 'Morpheus (405B, deep quality)' },
  { value: 'groq', label: 'Groq (70B, real-time speed)' },
  { value: 'auto', label: 'Auto (Morpheus gen + Groq synth)' }
] as const;

export default function CreateSeason() {
  const [name, setName] = useState('');
  const [durationWeeks, setDurationWeeks] = useState(8);
  const [lensRotation, setLensRotation] = useState<'fixed' | 'rotating' | 'hybrid'>('fixed');
  const [cronTime, setCronTime] = useState('08:00');
  const [provider, setProvider] = useState('morpheus');
  const [result, setResult] = useState<null | {
    id: string;
    hostToken: string;
    inviteLink: string;
  }>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    getStatus()
      .then((data) => setProvider(data.providerDefault || 'morpheus'))
      .catch(() => null);
  }, []);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const response = await createSeason({
        name,
        durationWeeks,
        lensRotation,
        cronTime,
        provider: provider as 'morpheus' | 'groq' | 'auto'
      });
      localStorage.setItem(`seasonHostToken:${response.id}`, response.hostToken);
      setResult(response);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="page">
      <header className="page__header">
        <h1>Create a Weekly Season</h1>
        <p>Define your council cadence and provider stack before adding questions.</p>
      </header>

      <form className="panel" onSubmit={handleSubmit}>
        <Field label="Season Name">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Council of Antechamber"
            required
          />
        </Field>

        <div className="grid">
          <Field label="Duration (weeks)">
            <input
              type="number"
              min={4}
              max={12}
              value={durationWeeks}
              onChange={(event) => setDurationWeeks(Number(event.target.value))}
            />
          </Field>

          <Field label="Monday Assignment Time">
            <input type="time" value={cronTime} onChange={(event) => setCronTime(event.target.value)} />
          </Field>
        </div>

        <Field label="Lens Rotation">
          <select value={lensRotation} onChange={(event) => setLensRotation(event.target.value as any)}>
            <option value="fixed">Fixed (keep same lens every week)</option>
            <option value="rotating">Rotating (new lens each week)</option>
            <option value="hybrid">Hybrid (mix fixed + rotating)</option>
          </select>
        </Field>

        <Field label="Provider Stack">
          <select value={provider} onChange={(event) => setProvider(event.target.value)}>
            {PROVIDERS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>

        {error ? <p className="error">{error}</p> : null}

        <Button type="submit" disabled={loading}>
          {loading ? 'Creating...' : 'Create Season'}
        </Button>
      </form>

      {result ? (
        <section className="panel panel--glow">
          <h2>Season Created</h2>
          <p>Host token (save this):</p>
          <code className="code-block">{result.hostToken}</code>

          <p>Invite link for players:</p>
          <code className="code-block">{result.inviteLink}</code>
        </section>
      ) : null}
    </div>
  );
}
