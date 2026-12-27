import type { Rule } from './api';
import { Check } from './Fields';
export function dates(value: string) {
  return value
    .split(',')
    .map((d) => d.trim())
    .filter(Boolean);
}
export function RuleForm({
  rule: r,
  set,
  rules,
}: {
  rule: Rule;
  set: (r: Rule) => void;
  rules: Rule[];
}) {
  const patch = (v: Partial<Rule>) => set({ ...r, ...v });
  return (
    <div className="fields">
      <label className="full">
        Task name
        <input value={r.title} required onChange={(e) => patch({ title: e.target.value })} />
      </label>
      <label>
        Category
        <input value={r.category} onChange={(e) => patch({ category: e.target.value })} />
      </label>
      <label>
        Milestone
        <input value={r.milestone} onChange={(e) => patch({ milestone: e.target.value })} />
      </label>
      <label>
        Scheduled date · optional
        <input type="date" value={r.on || ''} onChange={(e) => patch({ on: e.target.value || null })} />
      </label>
      <Check label="All-day event" value={r.event} set={(event) => patch({ event, repeat: 'once' })} />
      {!r.event && (
        <>
          <label>
            Minutes
            <input
              type="number"
              min="1"
              max="1440"
              value={r.minutes || ''}
              onChange={(e) => patch({ minutes: +e.target.value })}
            />
          </label>
          <label>
            Fixed time · optional
            <input
              type="time"
              value={r.at?.slice(0, 5) || ''}
              onChange={(e) => patch({ at: e.target.value || null })}
            />
          </label>
          <label>
            Repeat
            <select value={r.repeat} onChange={(e) => patch({ repeat: e.target.value })}>
              {['once', 'daily', 'weekly'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          {r.repeat !== 'once' && (
            <>
              <label>
                Repeat until
                <input
                  type="date"
                  value={r.until || ''}
                  onChange={(e) => patch({ until: e.target.value || null })}
                />
              </label>
              <label>
                Skip dates
                <input
                  placeholder="YYYY-MM-DD, …"
                  defaultValue={r.exceptions.join(', ')}
                  onBlur={(e) => patch({ exceptions: dates(e.target.value) })}
                />
              </label>
            </>
          )}
        </>
      )}
      {r.repeat === 'once' && (
        <label>
          Due date
          <input
            type="date"
            value={r.due || ''}
            onChange={(e) => patch({ due: e.target.value || null })}
          />
        </label>
      )}
      <label>
        Due time
        <input
          type="time"
          value={r.due_time?.slice(0, 5) || ''}
          onChange={(e) => patch({ due_time: e.target.value || null })}
        />
      </label>
      <label>
        Reminder lead · min
        <input
          type="number"
          placeholder="Default · −1 for off"
          min="-1"
          value={r.lead ?? ''}
          onChange={(e) => patch({ lead: e.target.value === '' ? null : +e.target.value })}
        />
      </label>
      <label>
        Weight per item
        <input
          type="number"
          min="1"
          max="100"
          value={r.weight || ''}
          onChange={(e) => patch({ weight: +e.target.value })}
        />
      </label>
      <label>
        Priority
        <select value={r.priority} onChange={(e) => patch({ priority: +e.target.value })}>
          {['High', 'Normal', 'Low'].map((v, i) => (
            <option key={v} value={i + 1}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <label>
        Start after
        <select value={r.after} onChange={(e) => patch({ after: e.target.value })}>
          <option value="">No prerequisite</option>
          {rules
            .filter((o) => o.id !== r.id && o.repeat === 'once')
            .map((o) => (
              <option key={o.id} value={o.id}>
                {o.title} {o.on}
              </option>
            ))}
        </select>
      </label>
      <label className="full">
        Checklist · one item per line
        <textarea
          defaultValue={r.items.join('\n')}
          onBlur={(e) =>
            patch({
              items: e.target.value
                .split('\n')
                .map((s) => s.trim())
                .filter(Boolean),
            })
          }
        />
      </label>
    </div>
  );
}
