import { useState } from 'react';
import { useLocation } from 'wouter';
import { Field, Button } from '../components/Field';
import { getInvite, joinGame } from '../lib/api';
import { savePlayerSession } from '../lib/session';

export default function JoinGame(props: { code: string }) {
  const [, navigate] = useLocation();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleJoin(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const invite = await getInvite(props.code);
      const join = await joinGame(invite.councilId, {
        name,
        email: email || undefined
      });
      savePlayerSession(invite.councilId, {
        playerId: join.playerId,
        playerToken: join.playerToken,
        seatNumber: join.seatNumber,
        avatarName: join.avatar?.name,
        epistemology: join.avatar?.epistemology,
        hint: join.hint
      });
      navigate(`/game/${invite.councilId}/assignment`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="page">
      <header className="page__header">
        <h1>Claim Your Seat</h1>
        <p>Enter your name to join the council. Optional email enables reminders.</p>
      </header>

      <form className="panel" onSubmit={handleJoin}>
        <Field label="Name">
          <input value={name} onChange={(event) => setName(event.target.value)} required />
        </Field>
        <Field label="Email (optional)">
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@email.com"
          />
        </Field>
        {error ? <p className="error">{error}</p> : null}
        <Button type="submit" disabled={loading}>
          {loading ? 'Joining...' : 'Join Game'}
        </Button>
      </form>
    </div>
  );
}
