import { memo } from 'react';
import {
  type Language,
  type SelectedAccountId,
  TRADING_ACCOUNTS,
} from '../types/trading';

interface AccountSelectorProps {
  selectedAccountId: SelectedAccountId;
  onChange: (nextAccountId: SelectedAccountId) => void;
  lang: Language;
}

export const AccountSelector = memo(function AccountSelector({
  selectedAccountId,
  onChange,
  lang,
}: AccountSelectorProps) {
  const groupLabel =
    lang === 'en'
      ? 'Select trading account'
      : lang === 'es'
        ? 'Seleccionar cuenta'
        : 'Seleziona conto';

  return (
    <div
      role="group"
      aria-label={groupLabel}
      className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#263042] bg-[#0B0E14] p-1"
    >
      {TRADING_ACCOUNTS.map((acc) => {
        const isSelected = selectedAccountId === acc.id;
        const isActiveAccount = acc.status === 'active';
        return (
          <button
            key={acc.id}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onChange(acc.id)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs transition-colors whitespace-nowrap ${
              isSelected
                ? isActiveAccount
                  ? 'border-emerald-400/70 bg-emerald-500/20 font-semibold text-emerald-100 shadow-xs'
                  : 'border-amber-400/70 bg-amber-500/20 font-semibold text-amber-100 shadow-xs'
                : 'border-transparent font-medium text-slate-300 hover:bg-[#161D2B] hover:text-white'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                isActiveAccount ? 'bg-emerald-400' : 'bg-amber-400/85'
              }`}
            />
            <span>{acc.label}</span>
          </button>
        );
      })}

      <button
        type="button"
        aria-pressed={selectedAccountId === 'all'}
        onClick={() => onChange('all')}
        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs transition-colors whitespace-nowrap ${
          selectedAccountId === 'all'
            ? 'border-sky-400/70 bg-sky-600/25 font-semibold text-sky-100 shadow-xs'
            : 'border-transparent font-medium text-slate-300 hover:bg-[#161D2B] hover:text-white'
        }`}
      >
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" />
        <span>All Accounts (Continuous)</span>
      </button>
    </div>
  );
});
