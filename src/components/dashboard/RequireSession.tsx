import { useEffect, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { getSession } from "../../lib/session";

export function RequireSession({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const session = getSession();

  useEffect(() => {
    if (!session) navigate("/login", { replace: true });
  }, [session, navigate]);

  if (!session) return null;
  return <>{children}</>;
}
