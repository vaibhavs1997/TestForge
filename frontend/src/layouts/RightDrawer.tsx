import React, { useId, useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';

export interface RightDrawerProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  placement?: 'left' | 'right' | 'center';
}

export function RightDrawer({ title, onClose, children, placement = 'right' }: RightDrawerProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-initial-focus]')?.focus();
    return () => dialog.close();
  }, []);
  const position = placement === 'center'
    ? 'mx-auto mt-[10vh] max-h-[80dvh] w-[min(34rem,94vw)] rounded-xl'
    : 'my-0 h-dvh max-h-none w-[min(24rem,92vw)] ' + (placement === 'left' ? 'ml-0' : 'mr-0');
  return (
    <dialog ref={ref} aria-labelledby={heading} onCancel={onClose}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
      className={'max-w-none overflow-y-auto bg-surface p-0 text-text shadow-xl backdrop:bg-black/40 ' + position}>
      <div className="min-h-full p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 id={heading}>{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 hover:bg-surface-secondary">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export default RightDrawer;
