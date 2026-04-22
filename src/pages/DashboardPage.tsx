import { motion } from "framer-motion";
import { getSession } from "../lib/session";
import { DashboardBackground } from "../components/dashboard/DashboardBackground";
import { DashboardNav } from "../components/dashboard/DashboardNav";
import { ActionSelectionCard } from "../components/dashboard/ActionSelectionCard";
import { AnalyzeHeroIcon } from "../components/dashboard/AnalyzeHeroIcon";
import { CompareHeroIcon } from "../components/dashboard/CompareHeroIcon";

export function DashboardPage() {
  const session = getSession();
  if (!session) return null;

  return (
    <div className="relative min-h-screen overflow-hidden">
      <DashboardBackground />

      <motion.div
        className="relative z-10 mx-auto flex min-h-screen max-w-[1280px] flex-col px-4 pb-10 pt-4 sm:px-6 lg:px-10"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="rounded-3xl border border-white/[0.07] bg-white/[0.02] shadow-[0_0_0_1px_rgba(255,255,255,0.04),inset_0_1px_0_0_rgba(255,255,255,0.04)] backdrop-blur-md">
          <DashboardNav session={session} />

          <main className="px-4 py-10 sm:px-8 sm:py-12 lg:px-12">
            <div className="mx-auto max-w-3xl text-center">
              <motion.h1
                className="text-[32px] font-bold tracking-tight text-white sm:text-[36px]"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
              >
                Welcome to DataSense
              </motion.h1>
              <motion.p
                className="mt-3 text-[16px] leading-relaxed text-[#A0AEC0]"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
              >
                Choose an action to start your data quality journey.
              </motion.p>
            </div>

            <div className="mx-auto mt-12 grid max-w-5xl grid-cols-1 gap-8 lg:grid-cols-2 lg:gap-10 lg:justify-items-center">
              <ActionSelectionCard
                variant="analyze"
                title="Analyze Data"
                description="Upload a dataset or connect to a database and assess its quality."
                buttonLabel="Start Analysis"
                to="/analyze"
                delay={0.12}
              >
                <AnalyzeHeroIcon />
              </ActionSelectionCard>
              <ActionSelectionCard
                variant="compare"
                title="Compare Data"
                description="Compare the quality of two datasets or databases to identify disparities."
                buttonLabel="Start Comparison"
                to="/compare"
                delay={0.2}
              >
                <CompareHeroIcon />
              </ActionSelectionCard>
            </div>
          </main>

          <footer className="flex flex-col items-center justify-between gap-4 border-t border-white/[0.06] px-6 py-6 text-[13px] text-[#A0AEC0] sm:flex-row sm:px-10">
            <p>© 2026 DataSense. All rights reserved.</p>
            <div className="flex gap-6">
              <a href="#" className="transition hover:text-white">
                Privacy Policy
              </a>
              <a href="#" className="transition hover:text-white">
                Terms of Service
              </a>
            </div>
          </footer>
        </div>
      </motion.div>
    </div>
  );
}
