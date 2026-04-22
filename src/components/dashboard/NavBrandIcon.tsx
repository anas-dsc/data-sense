/** Chart + magnifying glass mark for top nav (premium brand lockup). */
export function NavBrandIcon({ className = "" }: { className?: string }) {
  return (
    <div
      className={`relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl ${className}`}
      style={{
        background: "linear-gradient(145deg, #1E88E5 0%, #42A5F5 55%, #1565C0 100%)",
        boxShadow: "0 4px 24px -4px rgba(30, 136, 229, 0.55), inset 0 1px 0 rgba(255,255,255,0.2)",
      }}
      aria-hidden
    >
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" className="relative z-[1]">
        <rect x="3" y="14" width="3" height="5" rx="0.5" fill="white" fillOpacity="0.95" />
        <rect x="7.5" y="11" width="3" height="8" rx="0.5" fill="white" fillOpacity="0.95" />
        <rect x="12" y="8" width="3" height="11" rx="0.5" fill="white" fillOpacity="0.95" />
        <circle cx="16.5" cy="7.5" r="4" stroke="white" strokeWidth="1.8" fill="none" />
        <path d="M19.5 10.5l3 3" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </div>
  );
}
