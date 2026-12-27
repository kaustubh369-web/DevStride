import { useRef, useEffect, type ReactNode } from 'react';
import { X, BookOpen, Layers, CodeXml, Target, Rocket, Heart } from 'lucide-react';
export const icons = {
  book: BookOpen,
  layers: Layers,
  code: CodeXml,
  target: Target,
  rocket: Rocket,
  heart: Heart,
};
export function Badge({ icon, color }: { icon?: string; color?: string }) {
  const Icon = icons[icon as keyof typeof icons] || Layers;
  return (
    <span className="badge" style={{ color, background: color + '20' }}>
      <Icon size={20} />
    </span>
  );
}
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={close} className={wide ? 'wide' : ''}>
      <div className="between modalhead">
        <h2>{title}</h2>
        <button className="icon" aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Zone({ value, set }: { value: string; set: (v: string) => void }) {
  return (
    <label>
      Timezone
      <input required list="zones" value={value} onChange={(e) => set(e.target.value)} />
      <datalist id="zones">
        {['UTC', ...Intl.supportedValuesOf('timeZone')].map((z) => (
          <option key={z}>{z}</option>
        ))}
      </datalist>
    </label>
  );
}
export function Check({
  label,
  value,
  set,
}: {
  label: string;
  value: boolean;
  set: (v: boolean) => void;
}) {
  return (
    <label className="row">
      <input type="checkbox" checked={value} onChange={(e) => set(e.target.checked)} />
      {label}
    </label>
  );
}
