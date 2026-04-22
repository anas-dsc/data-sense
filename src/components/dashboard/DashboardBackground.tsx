import { motion } from "framer-motion";
import { WorldMapPattern } from "./WorldMapPattern";

export function DashboardBackground() {
  return (
    <>
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: "linear-gradient(165deg, #0B1E3C 0%, #132F5C 42%, #0d2244 100%)",
        }}
      />
      {/* Animated ambient gradient */}
      <motion.div
        className="pointer-events-none absolute -inset-[20%] opacity-40"
        style={{
          background:
            "radial-gradient(ellipse 50% 45% at 50% 45%, rgba(30, 136, 229, 0.22) 0%, transparent 55%), radial-gradient(ellipse 40% 35% at 70% 60%, rgba(34, 197, 94, 0.08) 0%, transparent 50%)",
        }}
        animate={{
          opacity: [0.35, 0.5, 0.35],
          scale: [1, 1.02, 1],
        }}
        transition={{ duration: 10, repeat: Infinity, ease: "easeInOut" }}
      />
      <div
        className="pointer-events-none absolute left-1/2 top-[38%] h-[min(70vh,520px)] w-[min(90vw,900px)] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-[0.35] blur-3xl"
        style={{
          background: "radial-gradient(circle, rgba(30, 136, 229, 0.35) 0%, transparent 68%)",
        }}
      />
      <WorldMapPattern />
    </>
  );
}
