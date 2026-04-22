import { useState } from "react";
import { motion } from "framer-motion";

/**
 * In-app branding: `public/favicon.png` (login, register, dashboard, processing).
 * Browser tab icon only: `index.html` → `/logoNoba.png` (do not use logoNoba in React).
 */
export const UI_LOGO_SRC = "/favicon.png";

type ImgProps = {
  className?: string;
  alt: string;
};

function BrandLogoImg({ className, alt }: ImgProps) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return <span className="text-[17px] font-semibold tracking-tight text-white">DataSense</span>;
  }
  return (
    <img
      src={UI_LOGO_SRC}
      alt={alt}
      className={className}
      onError={() => setFailed(true)}
    />
  );
}

/**
 * Navbar / compact branding — full-width image, height-constrained (not a square box).
 * Default matches SaaS nav: `h-10 w-auto`.
 */
export function LogoMark({
  className = "h-10 w-auto object-contain shrink-0",
  alt = "DataSense",
}: {
  className?: string;
  alt?: string;
}) {
  return <BrandLogoImg alt={alt} className={className} />;
}

/**
 * Auth and hero branding — larger mark, centered (no wrapper box, glow, or padding).
 * Default: `h-16 w-auto` for login / register.
 */
export function DataSenseLogo({
  className = "h-16 w-auto object-contain max-w-full",
  containerClassName = "",
}: {
  /** Classes for the `<img>` (height, width auto, object-contain). */
  className?: string;
  /** Optional wrapper spacing (e.g. `mb-2`). */
  containerClassName?: string;
}) {
  return (
    <motion.div
      className={`flex w-full justify-center ${containerClassName}`}
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
    >
      <BrandLogoImg alt="DataSense" className={className} />
    </motion.div>
  );
}
