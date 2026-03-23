import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { Field, Button } from '../components/Field';
import { getGame, respondToGame } from '../lib/api';
import { loadPlayerSession } from '../lib/session';

export default function Respond(props: { gameId: string }) {
  const [, navigate] = useLocation();
  const [game, setGame] = useState<any | null>(null);
  const [player, setPlayer] = useState<any | null>(null);
  const [content, setContent] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    async function load() {
      const session = loadPlayerSession(props.gameId);
      if (!session) return;
      try {
        const data = await getGame(props.gameId);
        setGame(data.council);
        setPlayer(data.players.find((p: any) => p.id === session.playerId));
      } catch (err) {
        setError((err as Error).message);
      }
    }

    load();
  }, [props.gameId]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const session = loadPlayerSession(props.gameId);
    if (!session) return;
    setLoading(true);
    setError(null);
    try {
      await respondToGame({
        gameId: props.gameId,
        playerId: session.playerId,
        playerToken: session.playerToken,
        content
      });
      navigate(`/game/${props.gameId}/lobby`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="page">
      <header className="page__header">
        <h1>Submit Your Response</h1>
        <p>{game ? game.question : 'Loading question...'}</p>
      </header>

      <form className="panel" onSubmit={handleSubmit}>
        {player ? (
          <div className="lens-pill">
            {player.avatarName} — {player.epistemology}
          </div>
        ) : null}

        <Field label="Your Response">
          <textarea
            rows={12}
            value={content}
            onChange={(event) => setContent(event.target.value)}
            placeholder="Write from your lens..."
            required
          />
        </Field>

        <div className="response-meta">
          <span>Word count: {content.trim().split(/\s+/).filter(Boolean).length}</span>
        </div>

        {error ? <p className="error">{error}</p> : null}

        <Button type="submit" disabled={loading}>
          {loading ? 'Submitting...' : 'Submit Response'}
        </Button>
      </form>
    </div>
  );
}
