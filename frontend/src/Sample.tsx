import { useState } from 'react';
import { CheckCircle2, Circle } from 'lucide-react';
import { pretty, shift } from './api';
import { newSetup, createPlan } from './quickPlans';
import { Modal } from './Fields';

export function sampleWeek(zone: string) {
  const s = newSetup('Exam', zone);
  s.name = 'Finals week';
  s.hours = 1;
  s.groups = [
    { name: 'Physics', list: 'Light\nWaves\nPractice paper', date: shift(s.start, 3) },
    { name: 'Maths', list: 'Series\nCalculus', date: shift(s.start, 6) },
  ];
  return createPlan(s);
}
export function Sample({ close, signup }: { close: () => void; signup: () => void }) {
  const [plan] = useState(() => sampleWeek(Intl.DateTimeFormat().resolvedOptions().timeZone));
  const [done, mark] = useState<string[]>([]);
  return (
    <Modal title="Try a sample plan" close={close}>
      <div className="body stack">
        <div className="between wrap">
          <strong>Finals week</strong>
          <small>2 exams · 1 hour per study day</small>
        </div>
        <progress aria-label="Demo completion" max={5} value={done.length} />
        <p role="status">
          {done.length} of 5 lessons done. Check off a lesson to see your progress. This demo resets
          when closed.
        </p>
        <div className="stack sample-list">
          {plan.rules
            .slice()
            .sort((a, b) => a.on!.localeCompare(b.on!))
            .map((r) =>
              r.event ? (
                <div className="between warning" key={r.id}>
                  <strong>◆ {r.title}</strong>
                  {pretty(r.on!)}
                </div>
              ) : (
                <button
                  className="between wrap"
                  key={r.id}
                  aria-pressed={done.includes(r.id)}
                  onClick={() =>
                    mark(done.includes(r.id) ? done.filter((id) => id !== r.id) : [...done, r.id])
                  }
                >
                  <span className="row">
                    {done.includes(r.id) ? <CheckCircle2 /> : <Circle />}
                    {r.title}
                  </span>
                  <small>{pretty(r.on!)}</small>
                </button>
              ),
            )}
        </div>
        <button className="primary" onClick={signup}>
          Build my own plan
        </button>
      </div>
    </Modal>
  );
}
