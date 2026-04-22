import { useCallback, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Eye, EyeOff, Loader2, Lock, Mail, User } from "lucide-react";
import { DataSenseLogo } from "../components/DataSenseLogo";
import { ApiError } from "../lib/apiClient";
import { registerAccount } from "../lib/authApi";

type FieldErrors = Partial<Record<"fullName" | "email" | "password" | "confirmPassword", string>>;

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(
  fullName: string,
  email: string,
  password: string,
  confirmPassword: string
): FieldErrors {
  const e: FieldErrors = {};
  if (!fullName.trim()) e.fullName = "Full name is required.";
  if (!email.trim()) e.email = "Email is required.";
  else if (!emailRegex.test(email.trim())) e.email = "Enter a valid email address.";
  if (!password) e.password = "Password is required.";
  else if (password.length < 8) e.password = "Use at least 8 characters.";
  if (!confirmPassword) e.confirmPassword = "Confirm your password.";
  else if (password !== confirmPassword) e.confirmPassword = "Passwords do not match.";
  return e;
}

export function RegisterPage() {
  const navigate = useNavigate();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const submitLock = useRef(false);

  const runValidation = useCallback(() => {
    const next = validate(fullName, email, password, confirmPassword);
    setErrors(next);
    return Object.keys(next).length === 0;
  }, [fullName, email, password, confirmPassword]);

  const blurField = (field: keyof FieldErrors) => {
    setTouched((t) => ({ ...t, [field]: true }));
    setErrors(validate(fullName, email, password, confirmPassword));
  };

  const revalidate = useCallback(() => {
    setErrors(validate(fullName, email, password, confirmPassword));
  }, [fullName, email, password, confirmPassword]);

  const showErr = (field: keyof FieldErrors) => Boolean(touched[field] && errors[field]);

  const inputShell =
    "relative flex items-stretch rounded-[10px] border bg-black/20 transition-[border-color,box-shadow] duration-200";

  const inputClass =
    "w-full rounded-[10px] bg-transparent py-[13px] pl-11 pr-4 text-[15px] text-white placeholder:text-[#A0AEC0]/70 outline-none ring-0";

  const iconLeft = "pointer-events-none absolute left-3.5 top-1/2 z-[1] -translate-y-1/2 text-[#A0AEC0]";

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting || success || submitLock.current) return;
    setFormError(null);
    setTouched({
      fullName: true,
      email: true,
      password: true,
      confirmPassword: true,
    });
    if (!runValidation()) return;

    submitLock.current = true;
    setSubmitting(true);
    try {
      await registerAccount({
        name: fullName.trim(),
        email: email.trim(),
        password,
      });
      setSuccess(true);
      window.setTimeout(() => {
        navigate("/login");
      }, 1400);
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
        if (err.status === 409) {
          setTouched((t) => ({ ...t, email: true }));
          setErrors((prev) => ({ ...prev, email: err.message }));
        }
      } else {
        setFormError("Something went wrong. Please try again.");
      }
    } finally {
      setSubmitting(false);
      submitLock.current = false;
    }
  }

  return (
    <motion.div
      className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
    >
      {/* Background */}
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
        <div
          className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-8 shadow-ds-card backdrop-blur-[10px]"
          style={{ width: "100%" }}
        >
          <DataSenseLogo containerClassName="mb-2" />

          <h1 className="mt-6 text-center text-[28px] font-semibold leading-tight text-white">
            Create an Account
          </h1>

          {success ? (
            <motion.div
              className="mt-8 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-center text-[15px] text-emerald-100"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
            >
              Account created successfully. Redirecting to login…
            </motion.div>
          ) : (
            <form className="mt-8 space-y-4" onSubmit={onSubmit} noValidate>
              {formError ? (
                <div
                  className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-center text-[13px] text-red-100"
                  role="alert"
                >
                  {formError}
                </div>
              ) : null}

              {/* Full name */}
              <div>
                <div
                  className={`${inputShell} border-white/10 ${
                    showErr("fullName") ? "border-red-400/50" : "focus-within:border-[#42A5F5]/55 focus-within:shadow-[0_0_0_3px_rgba(66,165,245,0.18)]"
                  }`}
                >
                  <User className={iconLeft} size={18} strokeWidth={2} aria-hidden />
                  <input
                    id="fullName"
                    name="fullName"
                    type="text"
                    autoComplete="name"
                    className={inputClass}
                    placeholder="Full name"
                    aria-invalid={showErr("fullName")}
                    aria-describedby={showErr("fullName") ? "fullName-error" : undefined}
                    value={fullName}
                    onChange={(ev) => {
                      setFullName(ev.target.value);
                      if (touched.fullName) revalidate();
                    }}
                    onBlur={() => blurField("fullName")}
                    disabled={submitting}
                  />
                </div>
                {showErr("fullName") ? (
                  <p id="fullName-error" className="mt-1.5 pl-1 text-[13px] text-red-300" role="alert">
                    {errors.fullName}
                  </p>
                ) : null}
              </div>

              {/* Email */}
              <div>
                <div
                  className={`${inputShell} border-white/10 ${
                    showErr("email") ? "border-red-400/50" : "focus-within:border-[#42A5F5]/55 focus-within:shadow-[0_0_0_3px_rgba(66,165,245,0.18)]"
                  }`}
                >
                  <Mail className={iconLeft} size={18} strokeWidth={2} aria-hidden />
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    className={inputClass}
                    placeholder="Email"
                    aria-invalid={showErr("email")}
                    aria-describedby={showErr("email") ? "email-error" : undefined}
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
                  <p id="email-error" className="mt-1.5 pl-1 text-[13px] text-red-300" role="alert">
                    {errors.email}
                  </p>
                ) : null}
              </div>

              {/* Password */}
              <div>
                <div
                  className={`${inputShell} border-white/10 ${
                    showErr("password") ? "border-red-400/50" : "focus-within:border-[#42A5F5]/55 focus-within:shadow-[0_0_0_3px_rgba(66,165,245,0.18)]"
                  }`}
                >
                  <Lock className={iconLeft} size={18} strokeWidth={2} aria-hidden />
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    className={`${inputClass} pr-12`}
                    placeholder="Password"
                    aria-invalid={showErr("password")}
                    aria-describedby={showErr("password") ? "password-error" : undefined}
                    value={password}
                    onChange={(ev) => {
                      setPassword(ev.target.value);
                      if (touched.password) revalidate();
                    }}
                    onBlur={() => blurField("password")}
                    disabled={submitting}
                  />
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 z-[1] -translate-y-1/2 rounded-lg p-2 text-[#A0AEC0] transition hover:bg-white/5 hover:text-white"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {showErr("password") ? (
                  <p id="password-error" className="mt-1.5 pl-1 text-[13px] text-red-300" role="alert">
                    {errors.password}
                  </p>
                ) : null}
                {password ? (
                  <p
                    className={`mt-2 pl-1 text-[12px] ${
                      password.length >= 8 ? "text-emerald-400/90" : "text-[#A0AEC0]"
                    }`}
                  >
                    At least 8 characters
                  </p>
                ) : null}
              </div>

              {/* Confirm */}
              <div>
                <div
                  className={`${inputShell} border-white/10 ${
                    showErr("confirmPassword")
                      ? "border-red-400/50"
                      : "focus-within:border-[#42A5F5]/55 focus-within:shadow-[0_0_0_3px_rgba(66,165,245,0.18)]"
                  }`}
                >
                  <Lock className={iconLeft} size={18} strokeWidth={2} aria-hidden />
                  <input
                    id="confirmPassword"
                    name="confirmPassword"
                    type={showConfirm ? "text" : "password"}
                    autoComplete="new-password"
                    className={`${inputClass} pr-12`}
                    placeholder="Confirm password"
                    aria-invalid={showErr("confirmPassword")}
                    aria-describedby={showErr("confirmPassword") ? "confirmPassword-error" : undefined}
                    value={confirmPassword}
                    onChange={(ev) => {
                      setConfirmPassword(ev.target.value);
                      if (touched.confirmPassword) revalidate();
                    }}
                    onBlur={() => blurField("confirmPassword")}
                    disabled={submitting}
                  />
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 z-[1] -translate-y-1/2 rounded-lg p-2 text-[#A0AEC0] transition hover:bg-white/5 hover:text-white"
                    onClick={() => setShowConfirm((s) => !s)}
                    aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
                    tabIndex={-1}
                  >
                    {showConfirm ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {showErr("confirmPassword") ? (
                  <p
                    id="confirmPassword-error"
                    className="mt-1.5 pl-1 text-[13px] text-red-300"
                    role="alert"
                  >
                    {errors.confirmPassword}
                  </p>
                ) : null}
              </div>

              <motion.button
                type="submit"
                disabled={submitting || success}
                className="relative mt-2 flex h-12 w-full items-center justify-center rounded-xl text-[16px] font-medium text-white shadow-ds-btn-hover transition-[transform,box-shadow] disabled:cursor-not-allowed disabled:opacity-70"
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
                    Signing up…
                  </>
                ) : (
                  "Sign Up"
                )}
              </motion.button>
            </form>
          )}

          {!success ? (
            <p className="mt-6 text-center text-[15px] text-[#A0AEC0]">
              Already have an account?{" "}
              <Link
                to="/login"
                className="font-medium text-[#42A5F5] underline-offset-4 transition hover:text-[#64B5F6] hover:underline"
              >
                Log In
              </Link>
            </p>
          ) : null}
        </div>
      </motion.div>
    </motion.div>
  );
}
