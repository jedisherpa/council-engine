import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { connectWs } from '../lib/ws';

export default function Deliberation(props: { gameId: string }) {
  const [act, setAct] = useState<number>(1);
  const [actTitle, setActTitle] = useState<string>('');
  const [positions, setPositions] = useState<any[]>([]);
  const [clashText, setClashText] = useState('');
  const [synthesis, setSynthesis] = useState<Record<string, string>>({});
  const [complete, setComplete] = useState(false);

  useEffect(() => {
    const ws = connectWs(`/ws/deliberation/${props.gameId}`, (message) => {
      if (message.type === 'act_start') {
        setAct(message.act);
        setActTitle(message.title);
      }
      if (message.type === 'position_reveal') {
        setPositions((prev) => [...prev, message]);
      }
      if (message.type === 'clash_stream') {
        setClashText((prev) => prev + message.delta);
      }
      if (message.type === 'synthesis_stream') {
        setSynthesis((prev) => ({
          ...prev,
          [message.artifact]: (prev[message.artifact] || '') + message.delta
        }));
      }
      if (message.type === 'force_advance') {
        setAct((prev) => prev + 1);
        setActTitle('Manual Advance');
      }
      if (message.type === 'deliberation_complete') {
        setComplete(true);
      }
    });
    return () => ws.close();
  }, [props.gameId]);

  return (
    <div className="page">
      <header className="page__header">
        <h1>Deliberation Theater</h1>
        <p>
          Act {act}: {actTitle}
        </p>
      </header>

      <section className="panel">
        <h3>Positions</h3>
        <div className="positions">
          {positions.map((pos, idx) => (
            <div key={idx} className="position-card">
              <strong>{pos.avatarName}</strong>
              <p className="muted">{pos.epistemology}</p>
              <p>{pos.content}</p>
              {pos.summary ? <p className="summary">{pos.summary}</p> : null}
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <h3>Clash Stream</h3>
        <pre className="stream">{clashText}</pre>
      </section>

      <section className="panel">
        <h3>Synthesis</h3>
        <div className="synthesis-grid">
          {['consensus', 'options', 'paradox', 'minority'].map((key) => (
            <div key={key} className="synthesis-card">
              <strong>{key}</strong>
              <pre>{synthesis[key] || ''}</pre>
            </div>
          ))}
        </div>
      </section>

      {complete ? (
        <section className="panel">
          <h3>Deliberation Complete</h3>
          <Link href={`/game/${props.gameId}/archive`}>
            <a className="btn btn--primary">Open Archive</a>
          </Link>
        </section>
      ) : null}
    </div>
  );
}
