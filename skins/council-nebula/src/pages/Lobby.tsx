import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { Button, Field } from '../components/Field';
import { deliberateGame, getLobby } from '../lib/api';
import { connectWs } from '../lib/ws';
import { loadHostToken } from '../lib/session';

export default function Lobby(props: { gameId: string }) {
  const [, navigate] = useLocation();
  const [players, setPlayers] = useState<any[]>([]);
  const [submittedSeats, setSubmittedSeats] = useState<Set<number>>(new Set());
  const [hostToken, setHostToken] = useState(loadHostToken(props.gameId));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getLobby(props.gameId)
      .then((data) => {
        setPlayers(data.players);
        const seatSet = new Set<number>();
        data.players.forEach((player) => {
          if (data.submitted.includes(player.id)) {
            seatSet.add(player.seatNumber);
          }
        });
        setSubmittedSeats(seatSet);
      })
      .catch((err) => setError((err as Error).message));

    const ws = connectWs(`/ws/lobby/${props.gameId}`, (message) => {
      if (message.type === 'response_submitted') {
        setSubmittedSeats((prev) => new Set(prev).add(message.seatNumber));
      }
      if (message.type === 'player_joined') {
        setPlayers((prev) => [...prev, { ...message.player, id: message.player.id ?? message.player.seatNumber }]);
      }
      if (message.type === 'player_swapped') {
        setPlayers((prev) =>
          prev.map((player) =>
            player.seatNumber === message.player.seatNumber
              ? { ...player, avatarName: message.player.newAvatar }
              : player
          )
        );
      }
    });
    return () => ws.close();
  }, [props.gameId]);

  async function handleDeliberate() {
    try {
      setError(null);
      await deliberateGame({ gameId: props.gameId, hostToken });
      navigate(`/game/${props.gameId}/deliberation`);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="page">
      <header className="page__header">
        <h1>Live Lobby</h1>
        <p>Waiting for responses. The host can start deliberation when ready.</p>
      </header>

      <section className="panel">
        <div className="lobby-grid">
          {players.map((player) => (
            <div
              key={player.id ?? player.seatNumber}
              className={`seat ${submittedSeats.has(player.seatNumber) ? 'seat--ready' : ''}`}
            >
              <strong>Seat {player.seatNumber}</strong>
              <span>{player.avatarName}</span>
              <span className="muted">{player.name}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <h3>Host Controls</h3>
        <Field label="Host Token">
          <input value={hostToken} onChange={(event) => setHostToken(event.target.value)} />
        </Field>
        {error ? <p className="error">{error}</p> : null}
        <Button onClick={handleDeliberate}>Begin Deliberation</Button>
      </section>
    </div>
  );
}
