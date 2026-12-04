import { useEffect } from 'react';
import type { TranslationSet } from '../i18n/translations';

interface ConfirmModalProps {
  isOpen: boolean;
  title?: string;
  message: string;
  confirmLabel?: string;
  isBusy?: boolean;
  t: TranslationSet;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmModal({
  isOpen,
  title,
  message,
  confirmLabel,
  isBusy = false,
  t,
  onCancel,
  onConfirm,
}: ConfirmModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isBusy) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isBusy, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={() => {
        if (!isBusy) onCancel();
      }}
    >
      <div
        className="w-full max-w-md rounded-lg border border-[#263042] bg-[#121721] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="confirm-modal-title" className="text-base font-semibold text-slate-100">
          {title ?? t.confirm.deleteTitle}
        </h3>
        <p className="mt-2 text-xs leading-relaxed text-slate-300">{message}</p>
        <div className="mt-6 flex items-center justify-end gap-3 border-t border-[#1E2634] pt-4">
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            className="rounded-md border border-[#263042] px-4 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-[#1B2230] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t.confirm.cancel}
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={onConfirm}
            className="rounded-md bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {confirmLabel ?? t.confirm.confirm}
          </button>
        </div>
      </div>
    </div>
  );
}
