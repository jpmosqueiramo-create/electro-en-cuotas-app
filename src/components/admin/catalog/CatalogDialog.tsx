"use client";
import { useLayoutEffect, useId, useRef, type ReactNode } from "react";

export function CatalogDialog({
  title, children, onClose, closeLabel = "Cerrar", closeDisabled = false, wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  closeLabel?: string;
  closeDisabled?: boolean;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      role="dialog"
      data-catalog-dialog
      aria-labelledby={titleId}
      onCancel={event => {
        event.preventDefault();
        if (!closeDisabled) onClose();
      }}
      className={`fixed inset-0 m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-2xl border border-border-color bg-surface text-text-primary shadow-xl open:flex backdrop:bg-brand-primary/30 backdrop:backdrop-blur-sm ${wide ? "max-w-5xl" : "max-w-2xl"}`}
    >
      <header className="flex shrink-0 items-start justify-between gap-3 border-b border-border-color px-4 py-3 sm:px-6">
        <h2 id={titleId} className="self-center font-heading text-xl font-bold text-brand-primary">{title}</h2>
        <button type="button" disabled={closeDisabled} className="min-h-11 shrink-0 rounded-lg border border-border-color px-3 text-sm disabled:opacity-50" onClick={onClose}>{closeLabel}</button>
      </header>
      <div className="min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6">{children}</div>
    </dialog>
  );
}

export function ConfirmDialog({ title, message, onConfirm, onClose, busy }: {
  title: string; message: string; onConfirm: () => void; onClose: () => void; busy: boolean;
}) {
  return <CatalogDialog title={title} onClose={onClose} closeDisabled={busy}>
    <p className="text-text-secondary">{message}</p>
    <div className="mt-5 flex flex-wrap justify-end gap-3"><button type="button" disabled={busy} onClick={onClose} className="min-h-11 rounded-xl border border-border-color px-4">Cancelar</button>
      <button type="button" disabled={busy} onClick={onConfirm} className="min-h-11 rounded-xl bg-brand-primary px-4 text-white disabled:opacity-50">{busy ? "Procesando…" : title}</button></div>
  </CatalogDialog>;
}
