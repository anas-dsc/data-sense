/** Two documents + checkmark for Compare card. */
export function CompareHeroIcon() {
  return (
    <div className="relative h-32 w-32 sm:h-36 sm:w-36">
      <div
        className="absolute inset-0 rounded-3xl opacity-90"
        style={{
          background:
            "radial-gradient(ellipse 80% 80% at 60% 40%, rgba(34, 197, 94, 0.3) 0%, transparent 65%), radial-gradient(ellipse 45% 45% at 25% 75%, rgba(74, 222, 128, 0.12) 0%, transparent 60%)",
        }}
      />
      <svg viewBox="0 0 120 120" className="relative h-full w-full drop-shadow-[0_8px_24px_rgba(34,197,94,0.35)]" aria-hidden>
        {/* Left doc */}
        <rect x="18" y="28" width="44" height="58" rx="6" fill="rgba(15,23,42,0.85)" stroke="rgba(148,163,184,0.5)" strokeWidth="2" />
        <rect x="26" y="40" width="20" height="4" rx="1" fill="#64748B" />
        <rect x="26" y="50" width="28" height="3" rx="1" fill="#475569" opacity="0.8" />
        <rect x="26" y="58" width="24" height="3" rx="1" fill="#475569" opacity="0.6" />
        <rect x="26" y="72" width="10" height="14" rx="2" fill="#22C55E" opacity="0.9" />
        <rect x="40" y="66" width="10" height="20" rx="2" fill="#4ADE80" opacity="0.95" />
        {/* Right doc */}
        <rect x="58" y="36" width="44" height="58" rx="6" fill="rgba(15,23,42,0.9)" stroke="rgba(148,163,184,0.55)" strokeWidth="2" />
        <rect x="66" y="48" width="20" height="4" rx="1" fill="#64748B" />
        <rect x="66" y="58" width="28" height="3" rx="1" fill="#475569" opacity="0.8" />
        <rect x="66" y="66" width="18" height="3" rx="1" fill="#475569" opacity="0.6" />
        <rect x="82" y="76" width="10" height="12" rx="2" fill="#22C55E" />
        <rect x="68" y="82" width="10" height="16" rx="2" fill="#86EFAC" />
        {/* Check badge */}
        <circle cx="60" cy="78" r="14" fill="#22C55E" stroke="#0F172A" strokeWidth="3" />
        <path
          d="M54 78 L58 82 L68 72"
          fill="none"
          stroke="white"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
