export type Session =
  | { type: "user"; userId: string; email: string; fullName?: string }
  | { type: "guest" };

const SESSION_KEY = "datasense_session_v1";

export function saveUserSession(input: { userId: string; email: string; fullName?: string }) {
  const s: Session = {
    type: "user",
    userId: input.userId,
    email: input.email,
    fullName: input.fullName,
  };
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
}

export function saveGuestSession() {
  const s: Session = { type: "guest" };
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
}

export function getSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Session;
    if (parsed?.type === "user" || parsed?.type === "guest") return parsed;
    return null;
  } catch {
    return null;
  }
}

export function clearSession() {
  sessionStorage.removeItem(SESSION_KEY);
}
