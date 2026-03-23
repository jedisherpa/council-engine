import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { Field, Button } from '../components/Field';
import { getGame, getAvailableLenses, swapLens } from '../lib/api';
import { loadPlayerSession, updatePlayerSession } from '../lib/session';

export default function Assignment(props: { gameId: string }) {
  const [, navigate] = useLocation();
  const [game, setGame] = useState<any | null>(null);
  const [player, setPlayer] = useState<any | null>(null);
  const [hint, setHint] = useState('');
  const [lenses, setLenses] = useState<any[]>([]);
  const [targetLensId, setTargetLensId] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const session = loadPlayerSession(props.gameId);
        if (!session) return;
        const data = await getGame(props.gameId);
        setGame(data.council);
        const current = data.players.find((p: any) => p.id === session.playerId);
        setPlayer(current ?? { avatarName: session.avatarName, epistemology: session.epistemology });
        setHint(session.hint || '');
      } catch (err) {
        setError((err as Error).message);
      }
    }

    load();
  }, [props.gameId]);

  useEffect(() => {
    getAvailableLenses(props.gameId)
      .then((data) => {
        setLenses(data.lenses);
        if (data.lenses[0]) setTargetLensId(data.lenses[0].id);
      })
      .catch(() => null);
  }, [props.gameId]);

  async function handleSwap() {
    const session = loadPlayerSession(props.gameId);
    if (!session || !targetLensId) return;
    setError(null);
    try {
      const response = await swapLens({
        gameId: props.gameId,
        playerId: session.playerId,
        targetLensId,
        playerToken: session.playerToken
      });
      setHint(response.newHint || '');
      updatePlayerSession(props.gameId, {
        avatarName: response.newAvatar?.name,
        epistemology: response.newAvatar?.epistemology,
        hint: response.newHint || ''
      });
      setPlayer((prev: any) => ({
        ...prev,
        avatarName: response.newAvatar?.name,
        epistemology: response.newAvatar?.epistemology
      }));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function handleRespond() {
    navigate(`/game/${props.gameId}/respond`);
  }

  return (
    <div className="page">
      <header className="page__header">
        <h1>Lens Assignment</h1>
        <p>Step into your epistemology and craft a response.</p>
      </header>

      {player ? (
        <section className="panel panel--glow">
          <div className="lens-card">
            <div>
              <h2>{player.avatarName}</h2>
              <p className="muted">{player.epistemology}</p>
            </div>
            <Button variant="ghost" onClick={handleRespond}>
              Write Response
            </Button>
          </div>

          <div className="hint">
            <h3>Hint</h3>
            <p>{hint || 'Hint will appear once the engine generates it.'}</p>
          </div>
        </section>
      ) : (
        <p>Loading assignment...</p>
      )}

      <section className="panel">
        <h3>Swap Lens (optional)</h3>
        <Field label="Available Lenses">
          <select value={targetLensId} onChange={(event) => setTargetLensId(event.target.value)}>
            {lenses.map((lens) => (
              <option key={lens.id} value={lens.id}>
                {lens.avatarName} — {lens.epistemology}
              </option>
            ))}
          </select>
        </Field>
        {error ? <p className="error">{error}</p> : null}
        <Button onClick={handleSwap}>Swap Lens</Button>
      </section>
    </div>
  );
}
