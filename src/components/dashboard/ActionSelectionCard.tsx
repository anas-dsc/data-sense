import { useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";

type Variant = "analyze" | "compare";

const palette: Record<
  Variant,
  {
    glow: string;
    glowMid: string;
    btnFrom: string;
    btnTo: string;
    shadowHover: string;
  }
> = {
  analyze: {
    glow: "rgba(30, 136, 229, 0.5)",
    glowMid: "rgba(66, 165, 245, 0.22)",
    btnFrom: "#1E88E5",
    btnTo: "#42A5F5",
    shadowHover: "0 0 56px -4px rgba(30, 136, 229, 0.55), 0 0 100px -20px rgba(66, 165, 245, 0.35)",
  },
  compare: {
    glow: "rgba(34, 197, 94, 0.45)",
    glowMid: "rgba(74, 222, 128, 0.2)",
    btnFrom: "#16A34A",
    btnTo: "#22C55E",
    shadowHover: "0 0 56px -4px rgba(34, 197, 94, 0.5), 0 0 100px -20px rgba(74, 222, 128, 0.3)",
  },
};

type Props = {
  variant: Variant;
  title: string;
  description: string;
  buttonLabel: string;
  to: string;
  children: React.ReactNode;
  delay?: number;
};

export function ActionSelectionCard({
  variant,
  title,
  description,
  buttonLabel,
  to,
  children,
  delay = 0,
}: Props) {
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const c = palette[variant];
  const go = () => {
    navigate(to);
  };

  return (
    <motion.article
      role="link"
      tabIndex={0}
      onClick={go}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          go();
        }
      }}
      initial={{ opacity: 0, y: 32 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
      whileHover={{
        scale: 1.03,
        transition: { duration: 0.25, ease: [0.4, 0, 0.2, 1] },
      }}
      whileTap={{ scale: 0.99 }}
      className="group relative flex min-h-[400px] w-full max-w-xl cursor-pointer flex-col rounded-2xl border border-white/[0.08] bg-white/[0.03] p-8 shadow-ds-card backdrop-blur-[12px] outline-none transition-[border-color] duration-300 ease-in-out focus-visible:ring-2 focus-visible:ring-[#42A5F5]/45 sm:min-h-[420px]"
      style={{
        boxShadow: "0 25px 50px -12px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.04)",
      }}
    >
      {/* Ambient hover glow */}
      <div
        className="pointer-events-none absolute -inset-3 rounded-3xl opacity-0 blur-2xl transition-opacity duration-300 ease-in-out group-hover:opacity-100"
        style={{
          background: `radial-gradient(ellipse 70% 50% at 50% 15%, ${c.glowMid} 0%, transparent 65%)`,
        }}
      />
      {/* Outer glow ring on hover */}
      <div
        className="pointer-events-none absolute -inset-[2px] rounded-2xl opacity-0 transition-opacity duration-300 ease-in-out group-hover:opacity-100"
        style={{ boxShadow: c.shadowHover }}
      />
      {/* Corner sparks */}
      <div
        className="pointer-events-none absolute -left-6 -top-6 h-36 w-36 rounded-full opacity-0 blur-3xl transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: `radial-gradient(circle, ${c.glow} 0%, transparent 72%)` }}
      />
      <div
        className="pointer-events-none absolute -bottom-8 -right-8 h-40 w-40 rounded-full opacity-0 blur-3xl transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: `radial-gradient(circle, ${c.glowMid} 0%, transparent 70%)` }}
      />

      <motion.div
        className="relative z-10 flex flex-1 flex-col"
        animate={reduceMotion ? undefined : { y: [0, -5, 0] }}
        transition={{ duration: 6.5, repeat: Infinity, ease: "easeInOut" }}
      >
        <div className="mb-6 flex justify-center">{children}</div>
        <h2 className="text-center text-[22px] font-bold tracking-tight text-white sm:text-2xl">{title}</h2>
        <p className="mx-auto mt-3 max-w-[320px] flex-1 text-center text-[15px] leading-relaxed text-[#A0AEC0]">
          {description}
        </p>
        <div className="mt-8 flex justify-center">
          <button
            type="button"
            className="relative z-20 inline-flex min-w-[200px] items-center justify-center rounded-full px-8 py-3 text-[15px] font-semibold text-white transition duration-200 ease-in-out group-hover:brightness-110"
            style={{
              background: `linear-gradient(90deg, ${c.btnFrom} 0%, ${c.btnTo} 100%)`,
              boxShadow: `0 10px 36px -8px ${c.glow}`,
            }}
            onClick={(e) => {
              e.stopPropagation();
              go();
            }}
          >
            {buttonLabel}
          </button>
        </div>
      </motion.div>

      <div
        className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-white/[0.06] transition-shadow duration-300 group-hover:shadow-[inset_0_0_24px_rgba(255,255,255,0.06)]"
        aria-hidden
      />
    </motion.article>
  );
}
