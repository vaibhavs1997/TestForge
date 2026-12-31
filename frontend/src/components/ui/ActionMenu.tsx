import React, { useId, useRef, useState } from 'react';
import { MoreHorizontal, type LucideIcon } from 'lucide-react';

export interface MenuAction {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
}

export function ActionMenu({ actions, label = 'More options', align = 'end', children }: { actions: MenuAction[]; label?: string; align?: 'auto' | 'end'; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [alignLeft, setAlignLeft] = useState(false);
  React.useLayoutEffect(() => {
    if (!open || align !== 'auto') return;
    const update = () => {
      const rect = trigger.current?.getBoundingClientRect();
      if (rect) setAlignLeft(rect.left < window.innerWidth - rect.right);
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [align, open]);
  const items = () => Array.from(root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:enabled') ?? []);
  const dismiss = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  React.useEffect(() => {
    if (!open) return;
    items()[0]?.focus();
    const outside = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', outside);
    return () => document.removeEventListener('mousedown', outside);
  }, [open]);

  return (
    <div ref={root} className="relative" onClick={e => e.stopPropagation()}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
      onKeyDown={event => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          dismiss();
        }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        if (!open) return setOpen(true);
        const options = items();
        const index = options.indexOf(event.target as HTMLButtonElement);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 :
          (index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
        options[next]?.focus();
      }}>
      <button type="button" ref={trigger} onClick={() => setOpen(!open)} aria-expanded={open}
        aria-haspopup="menu" aria-controls={open ? id : undefined} aria-label={label}
        className={children ? "flex h-10 items-center gap-2 rounded-lg border bg-surface px-4 font-medium hover:bg-surface-secondary" :
          "flex h-8 w-8 items-center justify-center rounded-lg text-text-secondary hover:bg-surface-secondary"}>
        {children ?? <MoreHorizontal size={18} />}
      </button>
      {open && <div role="menu" id={id} aria-label={label} className={'absolute top-full z-20 mt-1 w-max min-w-44 max-w-[85vw] rounded-lg border bg-surface p-1 shadow-lg ' + (alignLeft ? 'left-0' : 'right-0')}>
        {actions.map(({ label: text, onSelect, icon: Icon, destructive, disabled }) =>
          <button key={text} type="button" role="menuitem" tabIndex={-1} disabled={disabled}
            className={'flex w-full items-center gap-2 rounded-md px-3 py-2 hover:bg-surface-secondary focus:bg-surface-secondary disabled:opacity-50 ' +
              (destructive ? 'mt-1 border-t text-error' : 'text-text')}
            onClick={() => { dismiss(); onSelect(); }}>
            <Icon size={16} aria-hidden />{text}
          </button>)}
      </div>}
    </div>
  );
}
