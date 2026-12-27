import {clearIncomingReferral} from "../services/associateApi";
import {RegistrationReferralField, useRegistrationReferral} from "../components/RegistrationReferralField";
import {
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, Mail, MapPin, Phone, RotateCw, User } from "lucide-react";
import "../styles/react-auth.css";
import groceryBagImg from "../assets/images/mana-rover-grocery-bag.png";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const LOGIN_URL = import.meta.env.VITE_LOGIN_URL || "/react/login";

interface PendingOtp {
  masked_email: string;
  expiry_minutes: number;
  remaining_attempts: number;
  expired?: boolean;
}

interface RegistrationSessionPayload {
  success: boolean;
  authenticated: boolean;
  csrf_token: string;
  pending_otp: PendingOtp | null;
  login_url?: string;
}

interface RegistrationApiPayload {
  success: boolean;
  authenticated?: boolean;
  message?: string;
  code?: string;
  errors?: string[];
  masked_email?: string;
  expiry_minutes?: number;
  max_attempts?: number;
  remaining_attempts?: number;
  restart_required?: boolean;
  csrf_token?: string;
  redirect_url?: string;
  status?: string;
}

type RegistrationStage = "form" | "otp";
type NoticeKind = "success" | "error" | "info";

interface Notice {
  kind: NoticeKind;
  text: string;
}

interface UserRegistrationForm {
  full_name: string;
  email: string;
  phone: string;
  address: string;
}

const INITIAL_FORM: UserRegistrationForm = {
  full_name: "",
  email: "",
  phone: "",
  address: "",
};

function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

async function readJson<T>(response: Response): Promise<T> {
  return (await response.json().catch(() => ({}))) as T;
}

function apiMessage(payload: RegistrationApiPayload, fallback: string): string {
  return payload.message?.trim() || fallback;
}

export function UserRegistrationPage() {
  const navigate = useNavigate();
  const shouldReduceMotion = useReducedMotion();
  const otpInputRef = useRef<HTMLInputElement>(null);

  const [stage, setStage] = useState<RegistrationStage>("form");
  const [form, setForm] = useState<UserRegistrationForm>(INITIAL_FORM);
  const [otp, setOtp] = useState("");
  const [csrfToken, setCsrfToken] = useState("");
  const referral = useRegistrationReferral(csrfToken);
  const [maskedEmail, setMaskedEmail] = useState("");
  const [expiryMinutes, setExpiryMinutes] = useState(0);
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadRegistrationSession() {
      try {
        const response = await fetch(apiUrl("/react/api/register/user/session"), {
          credentials: "include",
          headers: { Accept: "application/json" },
        });
        const payload = await readJson<RegistrationSessionPayload>(response);

        if (cancelled) return;

        if (!response.ok || !payload.success) {
          throw new Error("Unable to load the registration session.");
        }

        setCsrfToken(payload.csrf_token);

        if (payload.authenticated) {
          navigate("/dashboard", { replace: true });
          return;
        }

        if (payload.pending_otp) {
          setMaskedEmail(payload.pending_otp.masked_email);
          setExpiryMinutes(payload.pending_otp.expiry_minutes);
          setRemainingAttempts(payload.pending_otp.remaining_attempts);
          setStage("otp");

          if (payload.pending_otp.expired) {
            setNotice({
              kind: "info",
              text: "The previous OTP expired. Use Resend OTP to continue.",
            });
          }
        }
      } catch (error) {
        if (!cancelled) {
          setNotice({
            kind: "error",
            text:
              error instanceof Error
                ? error.message
                : "Unable to load the registration session.",
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadRegistrationSession();

    return () => {
      cancelled = true;
    };
  }, [navigate]);

  useEffect(() => {
    if (stage === "otp") {
      window.setTimeout(() => otpInputRef.current?.focus(), 50);
    }
  }, [stage]);

  function updateField<K extends keyof UserRegistrationForm>(
    key: K,
    value: UserRegistrationForm[K],
  ) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function requestRegistrationOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);

    if (!form.full_name.trim()) {
      setNotice({ kind: "error", text: "Enter your full name." });
      return;
    }
    if (!form.email.trim()) {
      setNotice({ kind: "error", text: "Enter your email address." });
      return;
    }
    if (!form.phone.trim()) {
      setNotice({ kind: "error", text: "Enter your contact number." });
      return;
    }
    if (!form.address.trim()) {
      setNotice({ kind: "error", text: "Enter your delivery address." });
      return;
    }

    if (!referral.canSubmit) {
      setNotice({ kind: "error", text: "Verify your referral code or remove it before continuing." });
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch(
        apiUrl("/react/api/register/user/request-otp"),
        {
          method: "POST",
          credentials: "include",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            "X-CSRF-Token": csrfToken,
          },
          body: JSON.stringify({
            full_name: form.full_name.trim(),
            email: form.email.trim().toLowerCase(),
            phone: form.phone.trim(),
            address: form.address.trim(),
            referral_code: referral.code,
          }),
        },
      );
      const payload = await readJson<RegistrationApiPayload>(response);

      if (payload.csrf_token) setCsrfToken(payload.csrf_token);

      if (!response.ok || !payload.success) {
        if (payload.code === "csrf_failed") {
          window.location.reload();
          return;
        }
        if (payload.redirect_url) {
          if (
            payload.redirect_url.startsWith("/") &&
            !payload.redirect_url.startsWith("//")
          ) {
            navigate(payload.redirect_url, { replace: true });
          } else {
            window.location.assign(payload.redirect_url);
          }
          return;
        }
        throw new Error(apiMessage(payload, "Unable to send the registration OTP."));
      }

      setMaskedEmail(payload.masked_email || form.email.trim().toLowerCase());
      setExpiryMinutes(payload.expiry_minutes || 0);
      setRemainingAttempts(payload.max_attempts ?? null);
      setOtp("");
      setStage("otp");
      setNotice({
        kind: "success",
        text: payload.message || "Registration OTP sent successfully.",
      });
    } catch (error) {
      setNotice({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Unable to send the registration OTP.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function verifyRegistrationOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);

    if (!/^\d{6}$/.test(otp)) {
      setNotice({ kind: "error", text: "Enter the complete six-digit OTP." });
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch(
        apiUrl("/react/api/register/user/verify-otp"),
        {
          method: "POST",
          credentials: "include",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            "X-CSRF-Token": csrfToken,
          },
          body: JSON.stringify({ otp }),
        },
      );
      const payload = await readJson<RegistrationApiPayload>(response);

      if (payload.csrf_token) setCsrfToken(payload.csrf_token);
      if (typeof payload.remaining_attempts === "number") {
        setRemainingAttempts(payload.remaining_attempts);
      }

      if (!response.ok || !payload.success) {
        if (payload.code === "csrf_failed") {
          window.location.reload();
          return;
        }
        if (payload.restart_required) {
          setStage("form");
          setOtp("");
        }
        throw new Error(apiMessage(payload, "Unable to verify the OTP."));
      }

      if (!payload.authenticated) {
        throw new Error(
          "Registration was verified, but the login session was not created. Please try again.",
        );
      }

      clearIncomingReferral();
      // The register API now creates the authenticated session immediately.
      // Use a full navigation so app-level auth/session state is refreshed cleanly.
      const redirectUrl = payload.redirect_url || "/dashboard";
      if (redirectUrl.startsWith("/") && !redirectUrl.startsWith("//")) {
        window.location.assign(redirectUrl);
      } else {
        window.location.assign("/dashboard");
      }
      return;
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
      const response = await fetch(
        apiUrl("/react/api/register/user/resend-otp"),
        {
          method: "POST",
          credentials: "include",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            "X-CSRF-Token": csrfToken,
          },
          body: JSON.stringify({}),
        },
      );
      const payload = await readJson<RegistrationApiPayload>(response);

      if (!response.ok || !payload.success) {
        if (payload.code === "csrf_failed") {
          window.location.reload();
          return;
        }
        if (payload.restart_required) {
          setStage("form");
          setOtp("");
        }
        throw new Error(apiMessage(payload, "Unable to resend the OTP."));
      }

      setMaskedEmail(payload.masked_email || maskedEmail);
      setExpiryMinutes(payload.expiry_minutes || expiryMinutes);
      setRemainingAttempts(payload.max_attempts ?? null);
      setOtp("");
      setNotice({
        kind: "success",
        text: payload.message || "A new registration OTP was sent.",
      });
      otpInputRef.current?.focus();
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

  function editDetails() {
    setStage("form");
    setOtp("");
    setNotice(null);
  }

  return (
    <main className="mr-auth-page" aria-busy={loading}>
      <div className="mr-auth-grid">
        <section className="mr-auth-showcase" aria-label="Mana Rover overview">
          <div className="mr-auth-stage">
            <div className="mr-auth-arch" aria-hidden="true" />

            <svg
              className="mr-auth-route"
              viewBox="0 0 360 320"
              fill="none"
              aria-hidden="true"
            >
              <path
                className="mr-auth-route-path"
                d="M 48 168 C 56 64, 174 28, 304 42"
              />
            </svg>

            <span className="mr-auth-pin" aria-hidden="true">
              <MapPin size={16} strokeWidth={2} />
            </span>

            <motion.div
              className="mr-auth-bag-wrap"
              animate={shouldReduceMotion ? undefined : { y: [0, -6, 0] }}
              transition={
                shouldReduceMotion
                  ? undefined
                  : { duration: 6, repeat: Infinity, ease: "easeInOut" }
              }
            >
              <img
                src={groceryBagImg}
                alt="Mana Rover grocery shopping bag with fresh produce"
                className="mr-auth-bag-img"
                width={680}
                height={897}
              />
            </motion.div>
          </div>

          <div className="mr-auth-showcase-copy">
            <h1 className="mr-auth-showcase-title">
              Groceries,
              <br />
              Delivered
              <br />
              <span className="mr-auth-showcase-accent">Naturally.</span>
            </h1>
            <p className="mr-auth-showcase-sub">
              Quick Commerce, RoverMart and Farm Direct — all in one place.
            </p>
          </div>
        </section>

        <section className="mr-auth-panel" aria-label="Create customer account">
          <div className="mr-auth-card mr-auth-card--wide">
            <Link to="/" className="mr-auth-brand" aria-label="Mana Rover home">
              <span className="mr-auth-wordmark">MANA ROVER</span>
              <span className="mr-auth-brand-line" aria-hidden="true" />
            </Link>

            {notice && (
              <div
                className={`mr-auth-notice is-${notice.kind}`}
                role={notice.kind === "error" ? "alert" : "status"}
              >
                {notice.text}
              </div>
            )}

            {stage === "form" ? (
              <form className="mr-auth-form" onSubmit={requestRegistrationOtp} noValidate>
                <div className="mr-auth-card-head">
                  <h2 className="mr-auth-card-title">Create Your Account</h2>
                  <p className="mr-auth-card-desc">
                    Enter your details below. We will verify your email with a six-digit
                    code before activating your account.
                  </p>
                </div>

                <div className="mr-auth-field-grid">
                  <div className="mr-auth-field">
                    <label className="mr-auth-label" htmlFor="mr-reg-name">
                      Full Name
                    </label>
                    <div className="mr-auth-input-wrap">
                      <span className="mr-auth-input-icon" aria-hidden="true">
                        <User size={17} strokeWidth={1.8} />
                      </span>
                      <input
                        id="mr-reg-name"
                        className="mr-auth-input has-icon"
                        type="text"
                        value={form.full_name}
                        onChange={(e) => updateField("full_name", e.target.value)}
                        autoComplete="name"
                        placeholder="Your full name"
                        required
                        autoFocus
                      />
                    </div>
                  </div>

                  <div className="mr-auth-field">
                    <label className="mr-auth-label" htmlFor="mr-reg-phone">
                      Contact Number
                    </label>
                    <div className="mr-auth-input-wrap">
                      <span className="mr-auth-input-icon" aria-hidden="true">
                        <Phone size={17} strokeWidth={1.8} />
                      </span>
                      <input
                        id="mr-reg-phone"
                        className="mr-auth-input has-icon"
                        type="tel"
                        value={form.phone}
                        onChange={(e) => updateField("phone", e.target.value)}
                        autoComplete="tel"
                        inputMode="tel"
                        placeholder="+91 98765 43210"
                        required
                      />
                    </div>
                  </div>
                </div>

                <div className="mr-auth-field">
                  <label className="mr-auth-label" htmlFor="mr-reg-email">
                    Email Address
                  </label>
                  <div className="mr-auth-input-wrap">
                    <span className="mr-auth-input-icon" aria-hidden="true">
                      <Mail size={17} strokeWidth={1.8} />
                    </span>
                    <input
                      id="mr-reg-email"
                      className="mr-auth-input has-icon"
                      type="email"
                      value={form.email}
                      onChange={(e) => updateField("email", e.target.value)}
                      autoComplete="email"
                      placeholder="name@example.com"
                      required
                    />
                  </div>
                </div>

                <div className="mr-auth-field">
                  <label className="mr-auth-label" htmlFor="mr-reg-address">
                    Delivery Address
                  </label>
                  <div className="mr-auth-input-wrap mr-auth-textarea-wrap">
                    <textarea
                      id="mr-reg-address"
                      className="mr-auth-textarea"
                      rows={2}
                      value={form.address}
                      onChange={(e) => updateField("address", e.target.value)}
                      autoComplete="street-address"
                      placeholder="House/flat no, street, locality, landmark"
                      required
                    />
                  </div>
                </div>

                <RegistrationReferralField referral={referral} disabled={submitting} variant="minimal" />

                <button
                  className="mr-auth-primary-btn"
                  type="submit"
                  disabled={submitting || !csrfToken}
                >
                  {submitting ? (
                    <>
                      <span className="mr-auth-inline-spinner" aria-hidden="true" />
                      Sending OTP...
                    </>
                  ) : (
                    <>
                      Continue with Email OTP
                      <ArrowRight size={17} strokeWidth={2} />
                    </>
                  )}
                </button>

                <div>
                  <div className="mr-auth-divider">Other Options</div>
                  <div className="mr-auth-secondary-row">
                    <Link className="mr-auth-secondary-btn" to={LOGIN_URL}>
                      Login Instead
                    </Link>
                    <Link className="mr-auth-secondary-btn" to="/">
                      Back to Home
                    </Link>
                  </div>
                </div>
              </form>
            ) : stage === "otp" ? (
              <form className="mr-auth-form" onSubmit={verifyRegistrationOtp} noValidate>
                <div className="mr-auth-card-head">
                  <h2 className="mr-auth-card-title">Verify Your Email</h2>
                  <p className="mr-auth-card-desc">
                    Enter the 6-digit code sent to <strong>{maskedEmail}</strong>.
                  </p>
                </div>

                {(expiryMinutes > 0 || remainingAttempts !== null) && (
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
                  <label className="mr-auth-label" htmlFor="mr-reg-otp">
                    6-Digit Registration OTP
                  </label>
                  <div className="mr-auth-input-wrap">
                    <input
                      id="mr-reg-otp"
                      ref={otpInputRef}
                      className="mr-auth-input"
                      type="text"
                      value={otp}
                      onChange={(event) => handleOtpChange(event.target.value)}
                      onKeyDown={handleOtpKeyDown}
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={6}
                      autoComplete="one-time-code"
                      placeholder="000000"
                      aria-label="Six-digit user registration OTP"
                      style={{ textAlign: "center", letterSpacing: "0.42em", fontWeight: 600, fontSize: "1.125rem", fontVariantNumeric: "tabular-nums" }}
                    />
                  </div>
                </div>

                <button
                  className="mr-auth-primary-btn"
                  type="submit"
                  disabled={submitting || otp.length !== 6}
                >
                  {submitting ? (
                    <>
                      <span className="mr-auth-inline-spinner" aria-hidden="true" />
                      Verifying...
                    </>
                  ) : (
                    <>
                      Verify &amp; Create Account
                      <ArrowRight size={17} strokeWidth={2} />
                    </>
                  )}
                </button>

                <div className="mr-auth-link-row">
                  <button
                    type="button"
                    className="mr-auth-text-btn"
                    onClick={editDetails}
                    disabled={submitting || resending}
                  >
                    <ArrowLeft size={15} strokeWidth={2} />
                    Edit Details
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
              </form>
            ) : null}
          </div>
        </section>
      </div>
    </main>
  );
}

export default UserRegistrationPage;
