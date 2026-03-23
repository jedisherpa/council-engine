import { Link } from 'wouter';

export default function Home() {
  return (
    <div className="page">
      <section className="hero">
        <div className="hero__badge">Council Nebula</div>
        <h1>The Council Engine</h1>
        <p>
          Create a deliberation, assemble your council, and stream a live synthesis. Use Morpheus
          for deep perspective work or Groq for real-time speed — toggle per game.
        </p>
        <div className="hero__actions">
          <Link href="/create">
            <a className="btn btn--primary">Create Game</a>
          </Link>
          <Link href="/season/create">
            <a className="btn btn--ghost">Create Season</a>
          </Link>
        </div>
      </section>

      <section className="cards">
        <div className="card">
          <h3>Instant Game</h3>
          <p>One question, 2–12 players, live synthesis in a single session.</p>
          <Link href="/create">
            <a className="card__link">Set up an instant game</a>
          </Link>
        </div>
        <div className="card">
          <h3>Weekly Season</h3>
          <p>Run a recurring council: Monday assignments, Wednesday reminders, Friday synthesis.</p>
          <Link href="/season/create">
            <a className="card__link">Launch a season</a>
          </Link>
        </div>
        <div className="card">
          <h3>Manage Questions</h3>
          <p>Load your season and manage the weekly question schedule.</p>
          <Link href="/season/manage">
            <a className="card__link">Open the question console</a>
          </Link>
        </div>
      </section>
    </div>
  );
}
