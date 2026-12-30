import { useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  CodeXml,
  GraduationCap,
  Heart,
  Layers,
  Rocket,
  CalendarDays,
  Plus,
} from 'lucide-react';
import { starters, type Kind } from './quickPlans';
import './quick.css';
const symbols = {
  Custom: Plus,
  Class: CalendarDays,
  ExamRoutine: GraduationCap,
  Growth: Heart,
  Exam: GraduationCap,
  Project: Rocket,
  Roadmap: Layers,
  Learning: BookOpen,
  DSA: CodeXml,
  Habit: Heart,
};
const common: Kind[] = ['Exam', 'Project', 'Class', 'Habit', 'Custom'];
export function Starters({ select }: { select: (kind: Kind) => void }) {
  const [all, show] = useState(false);
  const rest = (Object.keys(starters) as Kind[]).filter((k) => !common.includes(k));
  return (
    <div className="starter-grid">
      {[...common, ...(all ? rest : [])].map((kind) => {
        const { name, hint, color } = starters[kind],
          Icon = symbols[kind];
        return (
          <button type="button" className="starter" key={kind} onClick={() => select(kind)}>
            <span className="starter-symbol" style={{ background: color + '1a', color }}>
              <Icon size={22} />
            </span>
            <span>
              <strong>{name}</strong>
              <small>{hint}</small>
            </span>
            <ChevronRight size={16} />
          </button>
        );
      })}
      {!all && (
        <button type="button" className="starter" onClick={() => show(true)}>
          <span className="starter-symbol">
            <ChevronDown size={22} />
          </span>
          <span>
            <strong>More options</strong>
            <small>{rest.map((k) => starters[k].name).join(', ')}</small>
          </span>
        </button>
      )}
    </div>
  );
}
