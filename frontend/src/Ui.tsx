import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';

export const athleteNumber = (n: number) => String(n).padStart(2, '0');
export const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'No se pudo completar la solicitud.';

export function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(word => word.charAt(0).toUpperCase()).join('');
}

export function Brand() {
  return <span className="brand"><span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>Pedana</span>;
}

export function Dialog({ title, eyebrow, subtitle, onClose, children, drawer = false }: {
  title: string;
  eyebrow?: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  drawer?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => element?.close();
  }, []);
  return <dialog ref={dialog} className={drawer ? 'modal drawer' : 'modal'} aria-labelledby="form-title"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="modal-inner">
      <header className="modal-head">
        {eyebrow && <span className="eyebrow dialog-badge">{eyebrow}</span>}
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        <h2 id="form-title">{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </header>
      {children}
    </div>
  </dialog>;
}
