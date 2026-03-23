import { useEffect, useState } from 'react';
import { Field, Button } from '../components/Field';
import { createGame, getStatus } from '../lib/api';

const PROVIDERS = [
  { value: 'morpheus', label: 'Morpheus (405B, deep quality)' },
  { value: 'groq', label: 'Groq (70B, real-time speed)' },
  { value: 'auto', label: 'Auto (Morpheus gen + Groq synth)' }
] as const;

export default function CreateGame() {
  const [question, setQuestion] = useState('');
  const [groupSize, setGroupSize] = useState(6);
  const [provider, setProvider] = useState('morpheus');
  const [positionRevealSeconds, setPositionRevealSeconds] = useState(15);
  const [result, setResult] = useState<null | {
    id: string;
    inviteLinks: Array<{ seatNumber: number; url: string }>;
    hostToken: string;
    provider: string;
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
      const response = await createGame({
        question,
        groupSize,
        mode: 'instant',
        provider: provider as 'morpheus' | 'groq' | 'auto',
        positionRevealSeconds
      });
      localStorage.setItem(`hostToken:${response.id}`, response.hostToken);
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
        <h1>Create an Instant Game</h1>
        <p>Set your question, choose your council size, and pick the model stack.</p>
      </header>

      <form className="panel" onSubmit={handleSubmit}>
        <Field label="Question" hint="The question the council will deliberate.">
          <textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            rows={4}
            placeholder="What should we do next?"
            required
          />
        </Field>

        <div className="grid">
          <Field label="Group Size">
            <input
              type="number"
              min={2}
              max={12}
              value={groupSize}
              onChange={(event) => setGroupSize(Number(event.target.value))}
            />
          </Field>

          <Field label="Position Reveal (seconds)" hint="Controls Act 1 pacing.">
            <input
              type="number"
              min={5}
              max={120}
              value={positionRevealSeconds}
              onChange={(event) => setPositionRevealSeconds(Number(event.target.value))}
            />
          </Field>
        </div>

        <Field label="Provider Stack" hint="Per-game override of the default provider.">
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
          {loading ? 'Creating...' : 'Create Game'}
        </Button>
      </form>

      {result ? (
        <section className="panel panel--glow">
          <h2>Game Created</h2>
          <p>Host token (save this):</p>
          <code className="code-block">{result.hostToken}</code>

          <p>Invite links:</p>
          <div className="invite-list">
            {result.inviteLinks.map((link) => (
              <div key={link.seatNumber} className="invite-row">
                <span>Seat {link.seatNumber}</span>
                <code>{link.url}</code>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
