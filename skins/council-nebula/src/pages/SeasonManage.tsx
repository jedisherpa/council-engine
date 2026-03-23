import { useEffect, useMemo, useState } from 'react';
import { Field, Button } from '../components/Field';
import { getSeason, getSeasonQuestions, saveSeasonQuestion } from '../lib/api';

const weekLabel = (week: number) => `Week ${week}`;

export default function SeasonManage() {
  const [seasonId, setSeasonId] = useState('');
  const [hostToken, setHostToken] = useState('');
  const [season, setSeason] = useState<any | null>(null);
  const [questions, setQuestions] = useState<Record<number, string>>({});
  const [status, setStatus] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const weeks = useMemo(() => {
    if (!season) return [] as number[];
    return Array.from({ length: season.durationWeeks }, (_, i) => i + 1);
  }, [season]);

  async function loadSeason() {
    if (!seasonId) return;
    setLoading(true);
    setError(null);
    try {
      const [seasonResp, questionsResp] = await Promise.all([
        getSeason(seasonId),
        getSeasonQuestions(seasonId)
      ]);
      setSeason(seasonResp.season);
      const map: Record<number, string> = {};
      questionsResp.questions.forEach((q) => {
        map[q.weekNumber] = q.question;
      });
      setQuestions(map);
      const storedToken = localStorage.getItem(`seasonHostToken:${seasonId}`);
      if (storedToken && !hostToken) {
        setHostToken(storedToken);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function saveWeek(weekNumber: number) {
    if (!hostToken) {
      setError('Host token required to save questions.');
      return;
    }
    setStatus('Saving...');
    setError(null);
    try {
      await saveSeasonQuestion({
        seasonId,
        weekNumber,
        question: questions[weekNumber] || '',
        hostToken
      });
      setStatus(`Saved ${weekLabel(weekNumber)}.`);
    } catch (err) {
      setError((err as Error).message);
      setStatus('');
    }
  }

  useEffect(() => {
    if (seasonId.length === 36) {
      loadSeason();
    }
  }, [seasonId]);

  return (
    <div className="page">
      <header className="page__header">
        <h1>Season Question Console</h1>
        <p>Load a season and set the weekly questions for your council.</p>
      </header>

      <section className="panel">
        <div className="grid">
          <Field label="Season ID">
            <input
              value={seasonId}
              onChange={(event) => setSeasonId(event.target.value)}
              placeholder="Paste the season UUID"
            />
          </Field>
          <Field label="Host Token">
            <input
              value={hostToken}
              onChange={(event) => setHostToken(event.target.value)}
              placeholder="Host token"
            />
          </Field>
        </div>
        <Button onClick={loadSeason} disabled={loading}>
          {loading ? 'Loading...' : 'Load Season'}
        </Button>
        {status ? <p className="status">{status}</p> : null}
        {error ? <p className="error">{error}</p> : null}
      </section>

      {season ? (
        <section className="panel panel--glow">
          <div className="season-meta">
            <div>
              <h2>{season.name}</h2>
              <p>Duration: {season.durationWeeks} weeks</p>
              <p>Provider: {season.llmProvider}</p>
            </div>
            <div className="season-pill">Week {season.currentWeek} active</div>
          </div>

          <div className="questions">
            {weeks.map((week) => (
              <div key={week} className="question-row">
                <div className="question-header">
                  <strong>{weekLabel(week)}</strong>
                  <Button variant="ghost" onClick={() => saveWeek(week)}>
                    Save
                  </Button>
                </div>
                <textarea
                  rows={3}
                  value={questions[week] || ''}
                  onChange={(event) =>
                    setQuestions((prev) => ({
                      ...prev,
                      [week]: event.target.value
                    }))
                  }
                  placeholder={`Enter the question for ${weekLabel(week)}`}
                />
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
