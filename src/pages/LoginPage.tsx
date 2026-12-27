import {
  type FormEvent,
  type KeyboardEvent,
  type ChangeEvent,
  type ClipboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useSearchParams } from "react-router-dom";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Mail,
  MapPin,
  RotateCw,
  ShoppingCart,
  Sprout,
  Zap,
} from "lucide-react";
import { getJwtAuthIdentity, notifyJwtAuthChanged } from "../lib/jwtAuth";
import { dashboardForRole, loginDestination } from "../lib/roleAccess";
import { syncGuestCartIntoAccount } from "../lib/guestCart";
import "../styles/react-auth.css";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

const USER_REGISTER_URL = "/register/user";

const OTP_LENGTH = 6;
const VERIFIED_REDIRECT_MS = 520;


interface AuthUser {
  id: string;
  full_name: string;
  email: string;
  role: string;
  status: string;
}

interface PendingOtp {
  masked_email: string;
  expiry_minutes: number;
  remaining_attempts: number;
}

interface AuthSessionPayload {
  success: boolean;
  authenticated: boolean;
  user: AuthUser | null;
  pending_otp: PendingOtp | null;
  csrf_token: string;
  dashboard_url: string;
}

interface AuthApiPayload {
  success: boolean;
  message?: string;
  code?: string;
  authenticated?: boolean;
  user?: AuthUser | null;
  masked_email?: string;
  expiry_minutes?: number;
  max_attempts?: number;
  remaining_attempts?: number;
  restart_required?: boolean;
  csrf_token?: string;
  redirect_url?: string;
  access_token?: string;
  token_type?: string;
  expires_in?: number;
}

type LoginStage = "email" | "otp" | "authenticated";
type NoticeKind = "success" | "error" | "info";

interface Notice {
  kind: NoticeKind;
  text: string;
}

function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

async function readJson<T>(response: Response): Promise<T> {
  const payload = (await response.json().catch(() => ({}))) as T;
  return payload;
}

function cleanNextUrl(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return "/dashboard";
  }
  return value;
}

function normaliseJwtUser(user: { id: string; email: string; full_name?: string; name?: string; role: string; status?: string }): AuthUser {
  return {
    id: user.id,
    email: user.email,
    full_name: user.full_name || user.name || "",
    role: user.role,
    status: user.status || "",
  };
}

function getErrorMessage(payload: AuthApiPayload, fallback: string): string {
  return payload.message?.trim() || fallback;
}

function GroceryCrateIllustration() {
  return (
    <svg
      className="mr-journey-crate-svg"
      viewBox="0 0 320 220"
      fill="none"
      aria-hidden="true"
    >
      {/* Thin horizontal grounding line */}
      <line
        x1="24"
        y1="208"
        x2="296"
        y2="208"
        stroke="#E5E7EB"
        strokeWidth="1.5"
        strokeLinecap="round"
      />

      {/* Small botanical leaves beside crate base */}
      <path d="M56 207 C45 198, 41 186, 51 181 C59 186, 60 198, 56 207 Z" fill="#4B9B4E" />
      <path d="M56 207 C61 199, 68 193, 66 186 C58 189, 55 198, 56 207 Z" fill="#69B86B" />
      <path d="M262 207 C271 199, 275 188, 266 184 C259 189, 258 199, 262 207 Z" fill="#59A85B" />

      {/* Crate inner back rim */}
      <rect x="74" y="106" width="172" height="18" rx="2" fill="#9B6633" />

      {/* Leafy greens (back-left) */}
      <path
        d="M116 116 C92 106, 78 80, 92 60 C106 54, 126 70, 128 112 Z"
        fill="#3F8A42"
      />
      <path
        d="M132 114 C112 96, 108 60, 124 44 C140 48, 152 74, 146 114 Z"
        fill="#56A654"
      />
      <path
        d="M106 114 C82 112, 72 94, 82 78 C96 78, 110 92, 114 114 Z"
        fill="#6FBD6B"
      />
      <path d="M126 58 L134 108" stroke="#2F6B32" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M97 72 L114 108" stroke="#2F6B32" strokeWidth="1.4" strokeLinecap="round" />

      {/* Carrots with feathery tops (center) */}
      <path d="M158 56 C152 44, 158 34, 166 42 C170 32, 178 38, 173 54 Z" fill="#499848" />
      <path d="M174 60 C172 48, 180 38, 186 48 C192 40, 198 48, 189 62 Z" fill="#5EAE5C" />
      <path
        d="M148 56 L170 52 L162 118 L146 118 Z"
        fill="#F27E26"
      />
      <path
        d="M167 60 L189 62 L176 118 L161 118 Z"
        fill="#E46C18"
      />
      <line x1="154" y1="74" x2="163" y2="74" stroke="#CE5B12" strokeWidth="1.4" strokeLinecap="round" />
      <line x1="171" y1="82" x2="180" y2="82" stroke="#C5540E" strokeWidth="1.4" strokeLinecap="round" />

      {/* Banana bunch (top-right) */}
      <path
        d="M196 98 C202 70, 224 48, 250 52 C240 66, 226 88, 220 112 Z"
        fill="#F6D04D"
      />
      <path
        d="M210 106 C218 78, 240 60, 260 66 C248 80, 234 98, 228 116 Z"
        fill="#E8BE35"
      />
      <path d="M248 52 L254 49" stroke="#764E2C" strokeWidth="3" strokeLinecap="round" />
      <path d="M258 66 L263 64" stroke="#764E2C" strokeWidth="2.5" strokeLinecap="round" />

      {/* Plump red tomatoes (front-left/center) */}
      <circle cx="128" cy="100" r="19" fill="#E23D34" />
      <path d="M118 92 C120 87, 126 86, 130 88" stroke="#F48A84" strokeWidth="2" strokeLinecap="round" />
      <path d="M128 81 L122 86 L128 84 L134 86 Z" fill="#3E8B40" />

      <circle cx="164" cy="102" r="17" fill="#CE2C2C" />
      <path d="M156 95 C158 91, 162 90, 166 91" stroke="#EE7A74" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M164 85 L159 90 L164 88 L169 90 Z" fill="#3E8B40" />

      {/* Red apple (front-right) */}
      <path
        d="M204 82 C192 82, 184 94, 188 110 C191 120, 200 122, 208 118 C216 122, 225 120, 228 110 C232 94, 224 82, 212 82 C209 82, 207 84, 204 82 Z"
        fill="#D6333F"
      />
      <path d="M208 84 L208 75" stroke="#6F4A2B" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M209 77 C214 72, 220 74, 218 80 C214 81, 210 80, 209 77 Z" fill="#4B9B4E" />

      {/* Wooden crate vertical corner posts & horizontal slats */}
      <rect x="68" y="116" width="184" height="92" rx="4" fill="#B47638" />
      {/* Top slat */}
      <rect x="64" y="114" width="192" height="26" rx="3" fill="#DCA76A" stroke="#9C622B" strokeWidth="1.25" />
      {/* Middle slat */}
      <rect x="64" y="146" width="192" height="25" rx="3" fill="#D09658" stroke="#9C622B" strokeWidth="1.25" />
      {/* Bottom slat */}
      <rect x="64" y="177" width="192" height="30" rx="3" fill="#C48849" stroke="#9C622B" strokeWidth="1.25" />

      {/* Vertical corner braces */}
      <rect x="70" y="112" width="18" height="96" rx="2" fill="#E3B37B" stroke="#9C622B" strokeWidth="1.25" />
      <rect x="232" y="112" width="18" height="96" rx="2" fill="#E3B37B" stroke="#9C622B" strokeWidth="1.25" />

      {/* Centered crate handle slot */}
      <rect x="138" y="122" width="44" height="9" rx="4.5" fill="#9B6633" />

      {/* Subtle wood nails */}
      <circle cx="79" cy="127" r="2" fill="#8E5A28" />
      <circle cx="241" cy="127" r="2" fill="#8E5A28" />
      <circle cx="79" cy="158.5" r="2" fill="#8E5A28" />
      <circle cx="241" cy="158.5" r="2" fill="#8E5A28" />
      <circle cx="79" cy="192" r="2" fill="#8E5A28" />
      <circle cx="241" cy="192" r="2" fill="#8E5A28" />
    </svg>
  );
}

const SERVICE_BADGES = [
  {
    id: "quick",
    label: "Quick Commerce",
    className: "mr-journey-badge mr-journey-badge--quick",
    icon: Zap,
    delay: 0.08,
  },
  {
    id: "ecommerce",
    label: "RoverMart Shopping",
    className: "mr-journey-badge mr-journey-badge--ecommerce",
    icon: ShoppingCart,
    delay: 0.18,
  },
  {
    id: "farm",
    label: "Farm-Direct Delivery",
    className: "mr-journey-badge mr-journey-badge--farm",
    icon: Sprout,
    delay: 0.28,
  },
] as const;

export function LoginPage() {
  const [searchParams] = useSearchParams();
  const shouldReduceMotion = useReducedMotion();
  const digitRefs = useRef<Array<HTMLInputElement | null>>(Array(OTP_LENGTH).fill(null));

  const nextUrl = useMemo(
    () => cleanNextUrl(searchParams.get("next")),
    [searchParams],
  );

  const [stage, setStage] = useState<LoginStage>("email");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [csrfToken, setCsrfToken] = useState("");
  const [maskedEmail, setMaskedEmail] = useState("");
  const [expiryMinutes, setExpiryMinutes] = useState(0);
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);
  const [dashboardUrl, setDashboardUrl] = useState("/dashboard");
  const [authenticatedUser, setAuthenticatedUser] = useState<AuthUser | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [verifiedSuccess, setVerifiedSuccess] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadSession() {
      setLoading(true);

      try {
        const response = await fetch(apiUrl("/react/api/auth/session"), {
          credentials: "include",
          headers: { Accept: "application/json" },
        });
        const payload = await readJson<AuthSessionPayload>(response);

        if (cancelled) return;

        if (!response.ok || !payload.success) {
          throw new Error("Unable to load login session.");
        }

        setCsrfToken(payload.csrf_token);
        setDashboardUrl(payload.dashboard_url || "/dashboard");

        // Validate JWT cookie against /auth/me, not a cached browser session.
        const identity = await getJwtAuthIdentity();
        if (cancelled) return;
        if (identity.authenticated && identity.user) {
          setAuthenticatedUser(normaliseJwtUser(identity.user));
          setDashboardUrl(dashboardForRole(identity.user.role));
          setStage("authenticated");
          return;
        }

        if (payload.pending_otp) {
          setMaskedEmail(payload.pending_otp.masked_email);
          setExpiryMinutes(payload.pending_otp.expiry_minutes);
          setRemainingAttempts(payload.pending_otp.remaining_attempts);
          setStage("otp");
        }
      } catch (error) {
        if (!cancelled) {
          setNotice({
            kind: "error",
            text:
              error instanceof Error
                ? error.message
                : "Unable to load login session.",
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadSession();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (stage !== "otp") return;

    const focusTimer = window.setTimeout(() => {
      digitRefs.current[0]?.focus();
    }, 80);

    return () => window.clearTimeout(focusTimer);
  }, [stage]);

  async function requestOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      setNotice({ kind: "error", text: "Enter your registered email address." });
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch(apiUrl("/react/api/auth/request-otp"), {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
        },
        body: JSON.stringify({
          email: normalizedEmail,
          next: nextUrl,
        }),
      });
      const payload = await readJson<AuthApiPayload>(response);

      if (!response.ok || !payload.success) {
        if (payload.code === "csrf_failed") {
          window.location.reload();
          return;
        }
        throw new Error(getErrorMessage(payload, "Unable to send the OTP."));
      }

      if (payload.authenticated && payload.redirect_url) {
        try { await syncGuestCartIntoAccount(); } catch { /* Will retry during cart/checkout. */ }
        window.location.assign(loginDestination(payload.user?.role, searchParams.has("next") ? nextUrl : payload.redirect_url));
        return;
      }

      if (payload.csrf_token) setCsrfToken(payload.csrf_token);
      setMaskedEmail(payload.masked_email || normalizedEmail);
      setExpiryMinutes(payload.expiry_minutes || 0);
      setRemainingAttempts(payload.max_attempts ?? null);
      setOtp("");
      setStage("otp");
      setNotice({
        kind: "success",
        text: payload.message || "OTP sent successfully.",
      });
    } catch (error) {
      setNotice({
        kind: "error",
        text: error instanceof Error ? error.message : "Unable to send the OTP.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function verifyOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);

    if (!/^\d{6}$/.test(otp)) {
      setNotice({ kind: "error", text: "Enter the complete six-digit OTP." });
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch(apiUrl("/react/api/auth/verify-otp"), {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
        },
        body: JSON.stringify({ otp }),
      });
      const payload = await readJson<AuthApiPayload>(response);

      if (payload.csrf_token) setCsrfToken(payload.csrf_token);

      if (!response.ok || !payload.success) {
        if (payload.code === "csrf_failed") {
          window.location.reload();
          return;
        }

        if (typeof payload.remaining_attempts === "number") {
          setRemainingAttempts(payload.remaining_attempts);
        }

        if (payload.restart_required) {
          setStage("email");
          setOtp("");
          setMaskedEmail("");
        }

        throw new Error(getErrorMessage(payload, "Unable to verify the OTP."));
      }

      // Login is complete only when FastAPI has issued a JWT *and* the
      // browser can authenticate with the new HttpOnly access cookie.
      if (!payload.access_token || payload.token_type?.toLowerCase() !== "bearer") {
        throw new Error("The server did not issue a JWT. Check that the updated backend is running.");
      }
      const identity = await getJwtAuthIdentity(true);
      if (!identity.authenticated || !identity.user) {
        throw new Error(
          "JWT login could not be confirmed. Check HTTPS, cookie settings, and the API proxy.",
        );
      }
      notifyJwtAuthChanged();
      if (identity.user.role === "user") {
        try { await syncGuestCartIntoAccount(); }
        catch { /* Cart remains in browser and will be retried on the cart/checkout page. */ }
      }
      const verifiedRole = identity.user.role;
      setAuthenticatedUser(normaliseJwtUser(identity.user));
      setDashboardUrl(dashboardForRole(verifiedRole));
      setNotice({
        kind: "success",
        text: payload.message || "Login successful.",
      });

      setVerifiedSuccess(true);
      window.setTimeout(() => {
        setStage("authenticated");
        window.location.assign(loginDestination(verifiedRole, searchParams.has("next") ? nextUrl : payload.redirect_url || dashboardUrl));
      }, VERIFIED_REDIRECT_MS);
    } catch (error) {
      setNotice({
        kind: "error",
        text: error instanceof Error ? error.message : "Unable to verify the OTP.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function resendOtp() {
    setNotice(null);
    setResending(true);

    try {
      const response = await fetch(apiUrl("/react/api/auth/resend-otp"), {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
        },
        body: JSON.stringify({}),
      });
      const payload = await readJson<AuthApiPayload>(response);

      if (payload.csrf_token) setCsrfToken(payload.csrf_token);

      if (!response.ok || !payload.success) {
        if (payload.code === "csrf_failed") {
          window.location.reload();
          return;
        }
        if (payload.restart_required) {
          setStage("email");
          setOtp("");
        }
        throw new Error(getErrorMessage(payload, "Unable to resend the OTP."));
      }

      setMaskedEmail(payload.masked_email || maskedEmail);
      setExpiryMinutes(payload.expiry_minutes || expiryMinutes);
      setOtp("");
      setNotice({
        kind: "success",
        text: payload.message || "A new OTP was sent.",
      });
      digitRefs.current[0]?.focus();
    } catch (error) {
      setNotice({
        kind: "error",
        text: error instanceof Error ? error.message : "Unable to resend the OTP.",
      });
    } finally {
      setResending(false);
    }
  }

  function handleOtpChange(value: string) {
    setOtp(value.replace(/\D/g, "").slice(0, 6));
  }

  function handleOtpKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" && otp.length !== 6) {
      event.preventDefault();
      setNotice({ kind: "error", text: "Enter the complete six-digit OTP." });
    }
  }

  function changeEmail() {
    setVerifiedSuccess(false);
    setStage("email");
    setOtp("");
    setMaskedEmail("");
    setRemainingAttempts(null);
    setNotice(null);
  }

  const otpDigits = useMemo(() => {
    const chars = otp.split("");
    while (chars.length < OTP_LENGTH) chars.push("");
    return chars.slice(0, OTP_LENGTH);
  }, [otp]);

  function setDigitAt(index: number, char: string) {
    const chars = otpDigits.slice();
    chars[index] = char;
    handleOtpChange(chars.join(""));
  }

  function handleDigitChange(index: number, e: ChangeEvent<HTMLInputElement>) {
    if (verifiedSuccess) return;
    const value = e.target.value;
    const lastChar = value.slice(-1);
    if (lastChar && !/^\d$/.test(lastChar)) return;

    setDigitAt(index, lastChar);
    if (lastChar && index < OTP_LENGTH - 1) {
      digitRefs.current[index + 1]?.focus();
    }
  }

  function handleDigitKeyDown(index: number, e: KeyboardEvent<HTMLInputElement>) {
    if (verifiedSuccess) return;

    if (e.key === "ArrowLeft" && index > 0) {
      e.preventDefault();
      digitRefs.current[index - 1]?.focus();
      return;
    }

    if (e.key === "ArrowRight" && index < OTP_LENGTH - 1) {
      e.preventDefault();
      digitRefs.current[index + 1]?.focus();
      return;
    }

    if (e.key === "Backspace" && !otpDigits[index] && index > 0) {
      e.preventDefault();
      setDigitAt(index - 1, "");
      digitRefs.current[index - 1]?.focus();
      return;
    }

    handleOtpKeyDown(e);
  }

  function handleDigitPaste(e: ClipboardEvent<HTMLDivElement>) {
    if (verifiedSuccess) return;
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, OTP_LENGTH);
    if (!pasted) return;
    handleOtpChange(pasted);
    const nextEmptyIndex = pasted.length < OTP_LENGTH ? pasted.length : OTP_LENGTH - 1;
    digitRefs.current[nextEmptyIndex]?.focus();
  }

  const hasEmailError = stage === "email" && notice?.kind === "error";

  return (
    <main className="mr-auth-page" aria-busy={loading}>
      <div className="mr-login-grid">
        <section className="mr-login-showcase" aria-label="Mana Rover grocery commerce">
          <div className="mr-journey-diagram">
            <svg
              className="mr-journey-paths"
              viewBox="0 0 560 365"
              preserveAspectRatio="none"
              fill="none"
              aria-hidden="true"
            >
              {/* Quick Commerce sweeping curve into crate */}
              <path
                className="mr-journey-path mr-journey-path--1"
                vectorEffect="non-scaling-stroke"
                d="M 88 106 C 68 176, 108 214, 168 228"
              />
              {/* RoverMart Shopping relaxed S-curve into crate produce */}
              <path
                className="mr-journey-path mr-journey-path--2"
                vectorEffect="non-scaling-stroke"
                d="M 244 44 C 216 96, 286 112, 260 156"
              />
              {/* Farm-Direct Delivery flowing smoothly through location pin into crate */}
              <path
                className="mr-journey-path mr-journey-path--3"
                vectorEffect="non-scaling-stroke"
                d="M 476 96 C 510 132, 514 164, 493 194 C 468 232, 422 246, 376 232"
              />
            </svg>

            {SERVICE_BADGES.map((badge) => {
              const Icon = badge.icon;
              return (
                <motion.div
                  key={badge.id}
                  className={badge.className}
                  initial={shouldReduceMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={
                    shouldReduceMotion
                      ? undefined
                      : { duration: 0.35, delay: badge.delay, ease: "easeOut" }
                  }
                >
                  <Icon
                    size={15}
                    strokeWidth={1.9}
                    className="mr-journey-badge-icon"
                    aria-hidden="true"
                  />
                  <span>{badge.label}</span>
                </motion.div>
              );
            })}

            <span className="mr-journey-pin" aria-hidden="true">
              <motion.span
                style={{ display: "inline-flex" }}
                animate={shouldReduceMotion ? undefined : { y: [0, -2.5, 0] }}
                transition={
                  shouldReduceMotion
                    ? undefined
                    : { duration: 3.2, repeat: Infinity, ease: "easeInOut" }
                }
              >
                <MapPin size={16} strokeWidth={2} />
              </motion.span>
            </span>

            <div className="mr-journey-crate-wrap">
              <motion.div
                initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: "easeOut" }}
              >
                <GroceryCrateIllustration />
              </motion.div>
            </div>
          </div>

          <div className="mr-login-copy">
            <h1 className="mr-login-headline">
              Fresh groceries, made{" "}
              <span className="mr-login-headline-accent">effortless.</span>
            </h1>
            <p className="mr-login-subtext">
              Quick Commerce, RoverMart, and Farm Direct delivery in one place.
            </p>
          </div>
        </section>

        <section className="mr-login-panel" aria-label="Account sign in">
          <div className="mr-login-card">
            <Link to="/" className="mr-login-brand" aria-label="Mana Rover home">
              <span className="mr-login-wordmark">MANA ROVER</span>
              <span className="mr-login-brand-line" aria-hidden="true" />
            </Link>

            {notice && (
              <div
                className={`mr-auth-notice is-${notice.kind}`}
                role={notice.kind === "error" ? "alert" : "status"}
              >
                {notice.text}
              </div>
            )}

            <AnimatePresence mode="wait" initial={false}>
              {stage === "authenticated" ? (
                <motion.div
                  key="authenticated"
                  initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={shouldReduceMotion ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                >
                  <div className="mr-login-card-head">
                    <h2 className="mr-login-card-title">You are already signed in</h2>
                    <p className="mr-login-card-desc">
                      Your Mana Rover session is active and ready.
                    </p>
                  </div>

                  <div className="mr-auth-session-box">
                    <span className="mr-auth-session-pill">
                      {authenticatedUser?.role || "Member"}
                    </span>
                    <span className="mr-auth-session-email">
                      {authenticatedUser?.full_name || authenticatedUser?.email || "Authenticated account"}
                    </span>
                  </div>

                  <div className="mr-auth-form">
                    <Link className="mr-login-primary-btn" to={dashboardUrl}>
                      Open Dashboard
                      <ArrowRight size={17} strokeWidth={2} />
                    </Link>
                    <div className="mr-login-secondary-links">
                      <Link className="mr-login-back-link" to="/">
                        <ArrowLeft size={15} strokeWidth={2} aria-hidden="true" />
                        Back to Home
                      </Link>
                    </div>
                  </div>
                </motion.div>
              ) : stage === "email" ? (
                <motion.form
                  key="email"
                  className="mr-auth-form"
                  onSubmit={requestOtp}
                  noValidate
                  initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={shouldReduceMotion ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                >
                  <div className="mr-login-card-head">
                    <h2 className="mr-login-card-title">Login with Email OTP</h2>
                    <p className="mr-login-card-desc">
                      Enter your registered email address. We&apos;ll send a six-digit login
                      OTP to your email.
                    </p>
                  </div>

                  <div className="mr-auth-field">
                    <label className="mr-auth-label" htmlFor="mr-login-email">
                      Registered Email
                    </label>
                    <div className={`mr-login-input-wrap ${hasEmailError ? "is-error" : ""}`}>
                      <span className="mr-login-input-prefix" aria-hidden="true">
                        <Mail size={17} strokeWidth={1.8} />
                      </span>
                      <input
                        id="mr-login-email"
                        className="mr-login-input"
                        type="email"
                        name="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        required
                        autoComplete="email"
                        autoFocus
                        placeholder="name@example.com"
                      />
                    </div>
                  </div>

                  <motion.button
                    className="mr-login-primary-btn"
                    type="submit"
                    disabled={submitting || !csrfToken}
                    whileTap={shouldReduceMotion ? undefined : { scale: 0.99 }}
                  >
                    {submitting ? (
                      <>
                        <span className="mr-auth-inline-spinner" aria-hidden="true" />
                        Sending OTP...
                      </>
                    ) : (
                      <>
                        Send Login OTP
                        <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
                      </>
                    )}
                  </motion.button>

                  <div className="mr-login-secondary-links">
                    <p className="mr-login-register-prompt">
                      New to Mana Rover?{" "}
                      <Link className="mr-login-register-link" to={USER_REGISTER_URL}>
                        Create an account
                      </Link>
                      {" · "}
                      <Link className="mr-login-register-link" to="/register/dealer">
                        Dealer registration
                      </Link>
                    </p>
                    <Link className="mr-login-back-link" to="/">
                      <ArrowLeft size={15} strokeWidth={2} aria-hidden="true" />
                      Back to Home
                    </Link>
                  </div>
                </motion.form>
              ) : (
                <motion.form
                  key="otp"
                  className="mr-auth-form"
                  onSubmit={verifyOtp}
                  noValidate
                  initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={shouldReduceMotion ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                >
                  <div className="mr-login-card-head">
                    <h2 className="mr-login-card-title">
                      {verifiedSuccess ? "Email verified" : "Enter Verification Code"}
                    </h2>
                    <p className="mr-login-card-desc">
                      {verifiedSuccess ? (
                        "Signing you into your Mana Rover account..."
                      ) : (
                        <>
                          Enter the 6-digit code sent to <strong>{maskedEmail}</strong>.
                        </>
                      )}
                    </p>
                  </div>

                  {!verifiedSuccess && (expiryMinutes > 0 || remainingAttempts !== null) && (
                    <div className="mr-otp-meta">
                      {expiryMinutes > 0 && (
                        <span>
                          Expires in <strong>{expiryMinutes} min</strong>
                        </span>
                      )}
                      {remainingAttempts !== null && (
                        <span>
                          <strong>{remainingAttempts}</strong> attempt
                          {remainingAttempts === 1 ? "" : "s"} left
                        </span>
                      )}
                    </div>
                  )}

                  <div className="mr-auth-field">
                    <label className="mr-auth-label" htmlFor="mr-otp-digit-0">
                      6-Digit Passcode
                    </label>
                    <div className="mr-otp-grid" onPaste={handleDigitPaste}>
                      {otpDigits.map((digit, index) => (
                        <input
                          key={index}
                          id={index === 0 ? "mr-otp-digit-0" : undefined}
                          ref={(el) => {
                            digitRefs.current[index] = el;
                          }}
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          autoComplete={index === 0 ? "one-time-code" : "off"}
                          maxLength={1}
                          value={digit}
                          onChange={(e) => handleDigitChange(index, e)}
                          onKeyDown={(e) => handleDigitKeyDown(index, e)}
                          className={`mr-otp-box ${digit ? "has-value" : ""}`}
                          disabled={verifiedSuccess || submitting}
                          aria-label={`OTP digit ${index + 1} of ${OTP_LENGTH}`}
                        />
                      ))}
                    </div>
                  </div>

                  <motion.button
                    className="mr-login-primary-btn"
                    type="submit"
                    disabled={submitting || otp.length !== OTP_LENGTH || verifiedSuccess}
                    whileTap={shouldReduceMotion ? undefined : { scale: 0.99 }}
                  >
                    {verifiedSuccess ? (
                      <>
                        <CheckCircle2 size={18} strokeWidth={2} />
                        Verified — Redirecting...
                      </>
                    ) : submitting ? (
                      <>
                        <span className="mr-auth-inline-spinner" aria-hidden="true" />
                        Verifying OTP...
                      </>
                    ) : (
                      <>
                        Verify and Login
                        <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
                      </>
                    )}
                  </motion.button>

                  {!verifiedSuccess && (
                    <div className="mr-auth-link-row">
                      <button
                        type="button"
                        className="mr-auth-text-btn"
                        onClick={changeEmail}
                        disabled={submitting || resending}
                      >
                        <ArrowLeft size={15} strokeWidth={2} />
                        Change Email
                      </button>

                      <button
                        type="button"
                        className="mr-auth-text-btn is-accent"
                        onClick={resendOtp}
                        disabled={resending || submitting}
                      >
                        <RotateCw size={14} strokeWidth={2} />
                        {resending ? "Sending..." : "Resend OTP"}
                      </button>
                    </div>
                  )}
                </motion.form>
              )}
            </AnimatePresence>
          </div>
        </section>
      </div>
    </main>
  );
}
