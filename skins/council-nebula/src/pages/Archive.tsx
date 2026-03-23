import { useEffect, useState } from 'react';
import { getArchive } from '../lib/api';

export default function Archive(props: { gameId: string }) {
  const [data, setData] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getArchive(props.gameId)
      .then(setData)
      .catch((err) => setError((err as Error).message));
  }, [props.gameId]);

  if (error) {
    return (
      <div className="page">
        <p className="error">{error}</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="page">
        <p>Loading archive...</p>
      </div>
    );
  }

  return (
    <div className="page">
      <header className="page__header">
        <h1>Archive</h1>
        <p>{data.council?.question}</p>
      </header>

      <section className="panel">
        <h3>Positions</h3>
        <div className="positions">
          {data.responses.map((response: any) => {
            const player = data.players.find((p: any) => p.id === response.playerId);
            return (
              <div key={response.id} className="position-card">
                <strong>{player?.avatarName}</strong>
                <p className="muted">{player?.epistemology}</p>
                <p>{response.content}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="panel">
        <h3>Synthesis Artifacts</h3>
        <div className="synthesis-grid">
          {data.artifacts.map((artifact: any) => (
            <div key={artifact.id} className="synthesis-card">
              <strong>{artifact.artifactType}</strong>
              <pre>{artifact.content}</pre>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
