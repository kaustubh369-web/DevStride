import {
  BookOpen,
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
export function Starters({ select }: { select: (kind: Kind) => void }) {
  return (
    <div className="starter-grid">
      {(Object.keys(starters) as Kind[]).map((kind) => {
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
    </div>
  );
}
