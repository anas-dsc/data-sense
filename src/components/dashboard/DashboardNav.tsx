import { useNavigate } from "react-router-dom";
import { ChevronDown, Sparkles } from "lucide-react";
import type { Session } from "../../lib/session";
import { clearSession } from "../../lib/session";
import { LogoMark } from "../DataSenseLogo";

type Props = {
  session: Session;
};

function displayName(session: Session): string {
  if (session.type === "guest") return "Guest";
  return session.fullName?.trim() || session.email.split("@")[0] || "User";
}

function initials(session: Session): string {
  const n = displayName(session);
  const parts = n.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return n.slice(0, 2).toUpperCase();
}

export function DashboardNav({ session }: Props) {
  const navigate = useNavigate();
  const name = displayName(session);

  return (
    <header className="relative z-20 flex flex-col gap-4 border-b border-white/[0.08] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-12">
      <div className="flex items-center gap-4">
        <LogoMark className="h-10 w-auto object-contain shrink-0" />
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-[#A0AEC0]">
            <Sparkles className="h-3 w-3 text-[#42A5F5]" aria-hidden />
            Powered by AI
          </span>
        </div>
      </div>

      <div className="flex items-center gap-3 sm:gap-4">
        <button
          type="button"
          className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.04] py-1.5 pl-1.5 pr-3 text-left transition hover:border-white/15 hover:bg-white/[0.07]"
          onClick={() => {
            clearSession();
            navigate("/login", { replace: true });
          }}
          aria-label="Account menu and sign out"
        >
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white"
            style={{
              background: "linear-gradient(135deg, #5C6BC0 0%, #3949AB 100%)",
              boxShadow: "0 0 0 2px rgba(255,255,255,0.12)",
            }}
          >
            {initials(session)}
          </div>
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold text-white">{name}</p>
            <p className="flex items-center gap-1.5 text-[12px] text-[#A0AEC0]">
              
            </p>
          </div>
          <ChevronDown className="h-4 w-4 shrink-0 text-[#A0AEC0]" aria-hidden />
        </button>
      </div>
    </header>
  );
}
