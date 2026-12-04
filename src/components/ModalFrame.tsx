import { useEffect, useId, useRef, type ReactNode } from 'react';

const FOCUSABLE = 'button:not(:disabled), select:not(:disabled), input:not(:disabled):not([type="hidden"]), a[href], [tabindex="0"]';
const activeDialogs: { dialog: HTMLElement; previous: Element | null }[] = [];
let bodyOverflowBeforeDialogs: string | undefined;

function isTopmostDialog(dialog: HTMLElement) {
  return !activeDialogs.some(({ dialog: candidate }) => candidate !== dialog
    && candidate.isConnected
    && Boolean(dialog.compareDocumentPosition(candidate) & Node.DOCUMENT_POSITION_FOLLOWING));
}

export function useDialogFocus(close?: () => void) {
  const ref = useRef<HTMLElement>(null);
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const focusedNestedDialog = activeDialogs.find(({ dialog: candidate }) => dialog.contains(candidate));
    const previous = focusedNestedDialog?.previous ?? document.activeElement;
    const parentDialog = dialog.parentElement?.closest<HTMLElement>('[role="dialog"][aria-modal="true"]');
    const restoreTarget = parentDialog && previous && !parentDialog.contains(previous) ? parentDialog : previous;
    if (activeDialogs.length === 0) bodyOverflowBeforeDialogs = document.body.style.overflow;
    activeDialogs.push({ dialog, previous });
    const focusable = () => [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((item) => !item.hidden && item.getClientRects().length);
    if (isTopmostDialog(dialog)) dialog.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isTopmostDialog(dialog)) return;
      if (event.key === 'Escape' && closeRef.current) {
        event.preventDefault();
        closeRef.current();
      }
      if (event.key !== 'Tab') return;
      const nodes = focusable();
      const first = nodes[0] ?? dialog;
      const last = nodes[nodes.length - 1] ?? dialog;
      const active = document.activeElement;
      if (active === dialog || !dialog.contains(active) || active === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      const dialogIndex = activeDialogs.map((active) => active.dialog).lastIndexOf(dialog);
      if (dialogIndex >= 0) activeDialogs.splice(dialogIndex, 1);
      if (activeDialogs.length === 0) {
        document.body.style.overflow = bodyOverflowBeforeDialogs ?? '';
        bodyOverflowBeforeDialogs = undefined;
      }
      if (restoreTarget instanceof HTMLElement && restoreTarget.isConnected) restoreTarget.focus({ preventScroll: true });
      else if (restoreTarget instanceof SVGElement && restoreTarget.isConnected) restoreTarget.focus();
    };
  }, []);
  return ref;
}

interface FrameProps {
  title: string;
  subtitle: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
  className?: string;
}

export function Frame({ title, subtitle, close, children, wide, className }: FrameProps) {
  const modalRef = useDialogFocus(close);
  const heading = useId();
  const description = useId();
  const modalClassName = ['strategy-modal', wide && 'modal-wide', className].filter(Boolean).join(' ');
  return <div className="modal-scrim" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
    <section ref={modalRef} className={modalClassName} role="dialog" aria-modal="true" aria-labelledby={heading} aria-describedby={description} tabIndex={-1}>
      <header className="modal-heading">
        <div><h2 id={heading}>{title}</h2><p id={description}>{subtitle}</p></div>
        <button className="modal-close" onClick={close} aria-label="关闭">×</button>
      </header>
      {children}
    </section>
  </div>;
}
