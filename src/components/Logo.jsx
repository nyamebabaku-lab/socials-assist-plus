import { useId } from 'react';

// Socials Assist Plus mark: a speech bubble holding a plus, violet → coral.
export function Mark({ size = 36, className }) {
  const g = `sap-g${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;   // own gradient id: a hidden copy elsewhere must not blank this one
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      <defs>
        <linearGradient id={g} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7c3aed" /><stop offset="1" stopColor="#f43f5e" /></linearGradient>
      </defs>
      <path d="M14 6h36a10 10 0 0 1 10 10v24a10 10 0 0 1-10 10H30l-12 9a2 2 0 0 1-3.2-1.6V50H14A10 10 0 0 1 4 40V16A10 10 0 0 1 14 6z" fill={`url(#${g})`} />
      <path d="M32 17v22M21 28h22" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
      <circle cx="49" cy="15" r="3" fill="#fff" opacity=".85" />
    </svg>
  );
}

export default function Logo({ size = 34, sub = true }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <Mark size={size} />
      <span className="leading-none">
        <span className="block text-[15px] font-extrabold tracking-tight text-slate-900 dark:text-white">Socials Assist<span className="bg-gradient-to-r from-brand-600 to-coral-500 bg-clip-text text-transparent"> Plus</span></span>
        {sub && <span className="mt-1 block text-[11px] font-medium text-slate-400">Plan · Schedule · Publish</span>}
      </span>
    </span>
  );
}
