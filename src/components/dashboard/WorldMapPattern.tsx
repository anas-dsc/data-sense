/**
 * Faint dotted world-map style overlay + subtle continent silhouettes.
 */
export function WorldMapPattern() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {/* Dot grid */}
      <div
        className="absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage: "radial-gradient(rgba(255,255,255,0.45) 1px, transparent 1px)",
          backgroundSize: "28px 28px",
        }}
      />
      {/* Abstract continent shapes (very low opacity) */}
      <svg
        className="absolute left-1/2 top-1/2 h-[120%] w-[120%] -translate-x-1/2 -translate-y-1/2 opacity-[0.035]"
        viewBox="0 0 1200 600"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M180 220c40-60 120-90 200-70 80 20 140 80 160 150 20 70-20 140-90 170s-150 20-210-30-90-120-60-220z"
          fill="white"
        />
        <path
          d="M520 140c100-40 220-20 300 40s120 160 100 260-100 170-220 180-240-50-280-160 20-220 100-320z"
          fill="white"
        />
        <path
          d="M900 200c60-20 120 0 160 50s50 120 10 180-110 80-180 60-120-70-130-140 40-130 140-150z"
          fill="white"
        />
        <path
          d="M200 380c80 20 150 80 170 150s-30 130-110 150-160-20-200-90 40-180 140-210z"
          fill="white"
        />
      </svg>
    </div>
  );
}
