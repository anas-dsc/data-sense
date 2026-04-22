import { useCallback, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react";
import { DataSenseLogo } from "../components/DataSenseLogo";
import { ApiError } from "../lib/apiClient";
import { loginAccount } from "../lib/authApi";
import { saveGuestSession, saveUserSession } from "../lib/session";

type FieldErrors = Partial<Record<"email" | "password", string>>;

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(email: string, password: string): FieldErrors {
  const e: FieldErrors = {};
  if (!email.trim()) e.email = "Email is required.";
  else if (!emailRegex.test(email.trim())) e.email = "Enter a valid email address.";
  if (!password) e.password = "Password is required.";
  return e;
}

export function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [forgotHint, setForgotHint] = useState(false);
  const submitLock = useRef(false);

  const runValidation = useCallback(() => {
    const next = validate(email, password);
    setErrors(next);
    return Object.keys(next).length === 0;
  }, [email, password]);

  const blurField = (field: keyof FieldErrors) => {
    setTouched((t) => ({ ...t, [field]: true }));
    setErrors(validate(email, password));
  };

  const revalidate = useCallback(() => {
    setErrors(validate(email, password));
  }, [email, password]);

  const showErr = (field: keyof FieldErrors) => Boolean(touched[field] && errors[field]);

  const inputShell =
    "relative flex items-stretch rounded-[10px] border border-white/10 bg-black/20 transition-[border-color,box-shadow] duration-200";

  const inputClass =
    "w-full rounded-[10px] bg-transparent py-[13px] pl-11 pr-4 text-[15px] text-white placeholder:text-[#A0AEC0]/70 outline-none ring-0";

  const iconLeft = "pointer-events-none absolute left-3.5 top-1/2 z-[1] -translate-y-1/2 text-[#A0AEC0]";

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting || submitLock.current) return;
    setFormError(null);
    setTouched({ email: true, password: true });
    if (!runValidation()) return;

    submitLock.current = true;
    setSubmitting(true);
    try {
      const user = await loginAccount({
        email: email.trim(),
        password,
      });
      saveUserSession({
        userId: String(user.id),
        email: user.email,
        fullName: user.name,
      });
      navigate("/dashboard", { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.message);
        if (err.status === 400) {
          const m = err.message.toLowerCase();
          if (m.includes("email")) {
            setErrors((prev) => ({ ...prev, email: err.message }));
          }
          if (m.includes("password")) {
            setErrors((prev) => ({ ...prev, password: err.message }));
          }
        }
      } else {
        setFormError("Something went wrong. Please try again.");
      }
    } finally {
      setSubmitting(false);
      submitLock.current = false;
    }
  }

  function continueAsGuest() {
    if (submitting) return;
    saveGuestSession();
    navigate("/dashboard", { replace: true });
  }

  return (
    <motion.div
      className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: "linear-gradient(160deg, #0B1E3C 0%, #132F5C 55%, #0f2748 100%)",
        }}
      />
      <div
        className="pointer-events-none absolute -left-32 top-1/4 h-[420px] w-[420px] rounded-full opacity-[0.22] blur-3xl"
        style={{ background: "radial-gradient(circle, #1E88E5 0%, transparent 68%)" }}
      />
      <div
        className="pointer-events-none absolute -right-24 bottom-0 h-[380px] w-[380px] rounded-full opacity-[0.18] blur-3xl"
        style={{ background: "radial-gradient(circle, #42A5F5 0%, transparent 70%)" }}
      />

      <motion.div
        className="relative z-10 mx-auto w-[90%] max-w-[400px] sm:w-[400px]"
        animate={{ y: [0, -5, 0] }}
        transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
      >
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-8 shadow-ds-card backdrop-blur-[10px]">
          <DataSenseLogo containerClassName="mb-2" />

          <h1 className="mt-6 text-center text-[28px] font-bold leading-tight text-white">Welcome Back</h1>

          <form className="mt-8 space-y-4" onSubmit={onSubmit} noValidate>
            {formError ? (
              <div
                className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-center text-[13px] text-red-100"
                role="alert"
              >
                {formError}
              </div>
            ) : null}

            <div>
              <div
                className={`${inputShell} ${
                  showErr("email") ? "border-red-400/50" : "focus-within:border-[#42A5F5]/55 focus-within:shadow-[0_0_0_3px_rgba(66,165,245,0.18)]"
                }`}
              >
                <Mail className={iconLeft} size={18} strokeWidth={2} aria-hidden />
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  className={inputClass}
                  placeholder="Enter your email"
                  aria-invalid={showErr("email")}
                  aria-describedby={showErr("email") ? "login-email-error" : undefined}
                  value={email}
                  onChange={(ev) => {
                    setEmail(ev.target.value);
                    if (touched.email) revalidate();
                    if (formError) setFormError(null);
                  }}
                  onBlur={() => blurField("email")}
                  disabled={submitting}
                />
              </div>
              {showErr("email") ? (
                <p id="login-email-error" className="mt-1.5 pl-1 text-[13px] text-red-300" role="alert">
                  {errors.email}
                </p>
              ) : null}
            </div>

            <div>
              <div
                className={`${inputShell} ${
                  showErr("password") ? "border-red-400/50" : "focus-within:border-[#42A5F5]/55 focus-within:shadow-[0_0_0_3px_rgba(66,165,245,0.18)]"
                }`}
              >
                <Lock className={iconLeft} size={18} strokeWidth={2} aria-hidden />
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  className={`${inputClass} pr-12`}
                  placeholder="Enter your password"
                  aria-invalid={showErr("password")}
                  aria-describedby={showErr("password") ? "login-password-error" : undefined}
                  value={password}
                  onChange={(ev) => {
                    setPassword(ev.target.value);
                    if (touched.password) revalidate();
                    if (formError) setFormError(null);
                  }}
                  onBlur={() => blurField("password")}
                  disabled={submitting}
                />
                <button
                  type="button"
                  className="absolute right-2 top-1/2 z-[1] -translate-y-1/2 rounded-lg p-2 text-[#A0AEC0] transition duration-200 hover:bg-white/5 hover:text-white"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {showErr("password") ? (
                <p id="login-password-error" className="mt-1.5 pl-1 text-[13px] text-red-300" role="alert">
                  {errors.password}
                </p>
              ) : null}
            </div>

            <div className="flex justify-end pt-0.5">
              <button
                type="button"
                className="text-[13px] font-medium text-[#42A5F5] transition duration-200 hover:text-[#64B5F6] hover:underline"
                onClick={() => {
                  setForgotHint(true);
                  window.setTimeout(() => setForgotHint(false), 4000);
                }}
              >
                Forgot password?
              </button>
            </div>
            {forgotHint ? (
              <p className="text-right text-[12px] text-[#A0AEC0]/90">Password reset is coming soon.</p>
            ) : null}

            <motion.button
              type="submit"
              disabled={submitting}
              className="relative mt-1 flex h-12 w-full items-center justify-center rounded-xl text-[16px] font-medium text-white shadow-ds-btn-hover transition-[transform,box-shadow] duration-200 disabled:cursor-not-allowed disabled:opacity-70"
              style={{
                background: "linear-gradient(90deg, #1E88E5 0%, #42A5F5 100%)",
              }}
              whileHover={submitting ? undefined : { scale: 1.02 }}
              whileTap={submitting ? undefined : { scale: 0.98 }}
              transition={{ type: "spring", stiffness: 400, damping: 28 }}
            >
              {submitting ? (
                <>
                  <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden />
                  Signing in…
                </>
              ) : (
                "Log In"
              )}
            </motion.button>
          </form>

          <div className="my-7 flex items-center gap-3">
            <div className="h-px flex-1 bg-white/10" />
            <button
              type="button"
              onClick={continueAsGuest}
              disabled={submitting}
              className="shrink-0 rounded-lg px-2 py-1 text-[13px] font-medium tracking-wide text-[#A0AEC0] transition duration-200 hover:bg-white/[0.06] hover:text-[#42A5F5] disabled:opacity-50"
            >
              Continue as Guest
            </button>
            <div className="h-px flex-1 bg-white/10" />
          </div>

          <p className="mt-6 text-center text-[15px] text-[#A0AEC0]">
            Don&apos;t have an account?{" "}
            <Link
              to="/register"
              className="font-medium text-[#42A5F5] underline-offset-4 transition duration-200 hover:text-[#64B5F6] hover:underline"
            >
              Sign up
            </Link>
          </p>
        </div>
      </motion.div>
    </motion.div>
  );
}
