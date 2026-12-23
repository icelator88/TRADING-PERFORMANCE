import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle } from 'lucide-react';

interface InfoTooltipProps {
  text?: string;
  content?: ReactNode;
  align?: 'left' | 'center' | 'right';
  label?: string;
  widthClass?: string;
}

export function InfoTooltip({
  text,
  content,
  align = 'center',
  label = 'Formula details',
  widthClass = 'w-64',
}: InfoTooltipProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  const isOpen = hovered || pinned;

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    const tooltip = tooltipRef.current;
    if (!trigger || !tooltip) return;

    const triggerRect = trigger.getBoundingClientRect();
    const tooltipRect = tooltip.getBoundingClientRect();
    const gap = 8;
    const viewportMargin = 12;

    let top = triggerRect.top - tooltipRect.height - gap;
    if (top < viewportMargin) {
      top = triggerRect.bottom + gap;
    }

    let left =
      align === 'left'
        ? triggerRect.left
        : align === 'right'
          ? triggerRect.right - tooltipRect.width
          : triggerRect.left + triggerRect.width / 2 - tooltipRect.width / 2;

    left = Math.max(
      viewportMargin,
      Math.min(left, window.innerWidth - tooltipRect.width - viewportMargin),
    );

    setCoords({ top, left });
  }, [align]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;
    const handleReposition = () => updatePosition();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPinned(false);
        setHovered(false);
      }
    };
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        pinned &&
        target &&
        !triggerRef.current?.contains(target) &&
        !tooltipRef.current?.contains(target)
      ) {
        setPinned(false);
      }
    };

    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleOutsideClick);
    return () => {
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [isOpen, pinned, updatePosition]);

  return (
    <span className="inline-flex shrink-0 items-center align-middle">
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-expanded={isOpen}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        onClick={(e) => {
          e.stopPropagation();
          setPinned((prev) => !prev);
        }}
        className={`inline-flex shrink-0 items-center cursor-help rounded-full transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 ${
          isOpen ? 'text-sky-300' : 'text-slate-500 hover:text-sky-300'
        }`}
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>

      {isOpen && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={tooltipRef}
              role="tooltip"
              style={
                coords
                  ? { top: coords.top, left: coords.left }
                  : { top: -9999, left: -9999, visibility: 'hidden' }
              }
              className={`pointer-events-none fixed z-[100] ${widthClass} max-w-[calc(100vw-2rem)] rounded-md border border-[#263042] bg-[#0B0E14]/95 px-3 py-2.5 text-left font-sans text-[11px] leading-relaxed font-normal normal-case tracking-normal text-slate-200 shadow-xl backdrop-blur-xs`}
            >
              {content ?? text}
            </div>,
            document.body,
          )
        : null}
    </span>
  );
}
