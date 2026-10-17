import { useState } from 'react';
import { HelpCircle } from 'lucide-react';

interface HelpIconProps {
  text: string;
  className?: string;
}

export function HelpIcon({ text, className = '' }: HelpIconProps) {
  const [show, setShow] = useState(false);

  return (
    <span className={`relative inline-flex ${className}`}>
      <button
        type="button"
        onMouseEnter={() => setShow(true)}
        onMouseLeave={() => setShow(false)}
        onClick={(e) => { e.stopPropagation(); setShow(!show); }}
        className="text-surface-400 transition hover:text-primary-500"
        aria-label="ข้อมูลเพิ่มเติม"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>
      {show && (
        <span
          className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-1 w-56 -translate-x-1/2 rounded-card bg-primary-900 px-3 py-2 text-xs leading-relaxed text-primary-50 shadow-lg animate-tooltip-in"
        >
          {text}
        </span>
      )}
    </span>
  );
}
