import { useId } from 'react';

// Socials Assist Plus mark: a teal speech bubble holding a plus, with a sunshine spark.
export function Mark({ size = 36, className }) {
  const g = `sap-g${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;   // own gradient id: a hidden copy elsewhere must not blank this one
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      <defs>
        <linearGradient id={g} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#14b8a6" /><stop offset="1" stopColor="#0f766e" /></linearGradient>
      </defs>
      <path d="M14 6h36a10 10 0 0 1 10 10v24a10 10 0 0 1-10 10H30l-12 9a2 2 0 0 1-3.2-1.6V50H14A10 10 0 0 1 4 40V16A10 10 0 0 1 14 6z" fill={`url(#${g})`} />
      <path d="M32 17v22M21 28h22" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
      <circle cx="51" cy="13" r="7" fill="#fbbf24" stroke="#fff" strokeWidth="2.5" />
    </svg>
  );
}

export default function Logo({ size = 34, sub = true, light }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <Mark size={size} />
      <span className="leading-none">
        <span className={`block text-[15px] font-extrabold tracking-tight ${light ? 'text-white' : 'text-ink-900 dark:text-white'}`}>Socials Assist <span className={light ? 'text-sun-300' : 'text-brand-700 dark:text-brand-300'}>Plus</span></span>
        {sub && <span className={`mt-1 block text-[11px] font-medium ${light ? 'text-white/70' : 'text-slate-400'}`}>Plan · Schedule · Publish</span>}
      </span>
    </span>
  );
}
