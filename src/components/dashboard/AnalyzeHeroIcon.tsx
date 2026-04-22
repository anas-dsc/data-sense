/** Large magnifying glass + bar chart illustration for Analyze card. */
export function AnalyzeHeroIcon() {
  return (
    <div className="relative h-32 w-32 sm:h-36 sm:w-36">
      <div
        className="absolute inset-0 rounded-3xl opacity-90"
        style={{
          background:
            "radial-gradient(ellipse 80% 80% at 40% 35%, rgba(30, 136, 229, 0.35) 0%, transparent 65%), radial-gradient(ellipse 50% 50% at 80% 80%, rgba(66, 165, 245, 0.15) 0%, transparent 60%)",
        }}
      />
      <svg viewBox="0 0 120 120" className="relative h-full w-full drop-shadow-[0_8px_24px_rgba(30,136,229,0.35)]" aria-hidden>
        <defs>
          <linearGradient id="abars" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4ADE80" />
            <stop offset="100%" stopColor="#22C55E" />
          </linearGradient>
        </defs>
        {/* Bars */}
        <rect x="22" y="72" width="14" height="28" rx="3" fill="url(#abars)" opacity="0.95" />
        <rect x="42" y="58" width="14" height="42" rx="3" fill="url(#abars)" opacity="0.95" />
        <rect x="62" y="48" width="14" height="52" rx="3" fill="url(#abars)" opacity="0.95" />
        {/* Magnifying glass */}
        <circle cx="72" cy="42" r="22" fill="none" stroke="#E0F2FE" strokeWidth="5" opacity="0.95" />
        <path d="M88 58 L102 72" stroke="#E0F2FE" strokeWidth="6" strokeLinecap="round" />
        <circle cx="72" cy="42" r="22" fill="none" stroke="#38BDF8" strokeWidth="2" opacity="0.5" />
      </svg>
    </div>
  );
}
