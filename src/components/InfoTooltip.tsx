import { HelpCircle } from 'lucide-react';

interface InfoTooltipProps {
  text: string;
  align?: 'left' | 'center' | 'right';
  label?: string;
}

export function InfoTooltip({
  text,
  align = 'center',
  label = 'Formula details',
}: InfoTooltipProps) {
  const positionClass =
    align === 'left'
      ? 'left-0'
      : align === 'right'
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';

  return (
    <span
      className="group relative inline-flex shrink-0 items-center cursor-help align-middle focus:outline-none"
      tabIndex={0}
      role="img"
      aria-label={label}
    >
      <HelpCircle className="h-3.5 w-3.5 text-slate-500 transition-colors group-hover:text-sky-300 group-focus-visible:text-sky-300" />
      <span
        role="tooltip"
        className={`pointer-events-none invisible absolute bottom-full z-50 mb-2 w-64 max-w-[calc(100vw-2rem)] rounded-md border border-[#263042] bg-[#0B0E14]/95 px-3 py-2 font-sans text-[11px] leading-relaxed font-normal normal-case tracking-normal text-slate-200 opacity-0 shadow-xl backdrop-blur-xs transition-opacity duration-150 group-hover:visible group-hover:opacity-100 group-focus-visible:visible group-focus-visible:opacity-100 ${positionClass}`}
      >
        {text}
      </span>
    </span>
  );
}
