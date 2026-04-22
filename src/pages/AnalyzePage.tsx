import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft } from "lucide-react";
import { DashboardBackground } from "../components/dashboard/DashboardBackground";
import { ChooseDataSourceCard } from "../components/analyze/ChooseDataSourceCard";

export function AnalyzePage() {
  return (
    <div className="relative min-h-screen overflow-hidden">
      <DashboardBackground />
      <motion.div
        className="relative z-10 mx-auto flex min-h-screen max-w-[960px] flex-col px-4 py-8 sm:px-6 sm:py-12"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      >
        <Link
          to="/dashboard"
          className="mb-8 inline-flex w-fit items-center gap-2 text-[14px] font-medium text-[#42A5F5] transition hover:text-[#64B5F6]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to dashboard
        </Link>

        <div className="mx-auto w-full text-center">
          <h1 className="text-[28px] font-bold tracking-tight text-white sm:text-[32px]">Choose Your Data Source</h1>
          <p className="mt-2 text-[16px] text-[#A0AEC0]">
            Upload a file or connect a database to begin quality analysis.
          </p>
        </div>

        <div className="mx-auto mt-10 w-full flex-1">
          <ChooseDataSourceCard />
        </div>
      </motion.div>
    </div>
  );
}
