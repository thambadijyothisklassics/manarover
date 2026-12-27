import { type FormEvent, useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  Mail,
  MessageSquare,
  Phone,
  Tag,
  User,
} from "lucide-react";

import supportIllustration from "../assets/images/mana-rover-support-illustration.png";
import "../styles/contact-us.css";

type ContactOtpState = {
  verified?: boolean;
  verified_email?: string;
  pending?: boolean;
  expired?: boolean;
  masked_email?: string;
  expiry_minutes?: number;
  max_attempts?: number;
  remaining_attempts?: number;
  resend_seconds?: number;
};

type SupportSession = {
  success: boolean;
  authenticated: boolean;
  csrf_token: string;
  user?: {
    full_name?: string;
    email?: string;
    phone?: string;
  } | null;
  contact_otp?: ContactOtpState | null;
};

type OtpResponse = {
  success?: boolean;
  message?: string;
  code?: string;
  csrf_token?: string;
  masked_email?: string;
  verified_email?: string;
  verified?: boolean;
  expiry_minutes?: number;
  max_attempts?: number;
  remaining_attempts?: number;
  retry_after_seconds?: number;
  restart_required?: boolean;
};

type ContactResponse = {
  success?: boolean;
  message?: string;
  code?: string;
  csrf_token?: string;
  contact_number?: string;
  email_verified?: boolean;
};

type FormState = {
  full_name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
};

const EMPTY_FORM: FormState = {
  full_name: "",
  email: "",
  phone: "",
  subject: "",
  message: "",
};

export default function ContactUsPage() {
  const shouldReduceMotion = useReducedMotion();

  const [csrfToken, setCsrfToken] = useState("");
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [otpBusy, setOtpBusy] = useState(false);
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpVerified, setOtpVerified] = useState(false);
  const [maskedEmail, setMaskedEmail] = useState("");
  const [otpExpiryMinutes, setOtpExpiryMinutes] = useState(5);
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    void fetch("/react/api/support/session", {
      credentials: "include",
      headers: { Accept: "application/json" },
    })
      .then(async (response) => {
        const payload = (await response
          .json()
          .catch(() => ({}))) as SupportSession;

        if (!response.ok || payload.success !== true) {
          throw new Error("Unable to initialise the contact form.");
        }

        if (!active) return;

        setCsrfToken(payload.csrf_token || "");

        const initialEmail = payload.user?.email || "";

        setForm((current) => ({
          ...current,
          full_name: current.full_name || payload.user?.full_name || "",
          email: current.email || initialEmail,
          phone: current.phone || payload.user?.phone || "",
        }));

        const contactOtp = payload.contact_otp;

        if (
          contactOtp?.verified &&
          contactOtp.verified_email &&
          initialEmail &&
          contactOtp.verified_email.toLowerCase() === initialEmail.toLowerCase()
        ) {
          setOtpSent(true);
          setOtpVerified(true);
          setMaskedEmail(contactOtp.masked_email || contactOtp.verified_email);
          setOtpExpiryMinutes(contactOtp.expiry_minutes || 5);
        } else if (contactOtp?.pending && initialEmail) {
          setOtpSent(true);
          setOtpVerified(false);
          setMaskedEmail(contactOtp.masked_email || initialEmail);
          setOtpExpiryMinutes(contactOtp.expiry_minutes || 5);
          setRemainingAttempts(
            typeof contactOtp.remaining_attempts === "number"
              ? contactOtp.remaining_attempts
              : null,
          );
          setResendIn(Math.max(0, Number(contactOtp.resend_seconds || 0)));
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? `${err.message} Refresh and try again.`
            : "Unable to initialise the contact form. Refresh and try again.",
        );
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (resendIn <= 0) return;

    const timer = window.setInterval(() => {
      setResendIn((current) => Math.max(0, current - 1));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [resendIn]);

  const updateField = (key: keyof FormState, value: string) => {
    setForm((current) => ({
      ...current,
      [key]: value,
    }));
  };

  const resetEmailVerification = () => {
    setOtp("");
    setOtpSent(false);
    setOtpVerified(false);
    setMaskedEmail("");
    setRemainingAttempts(null);
    setResendIn(0);
    setNotice("");
    setError("");
  };

  const requestOtp = async () => {
    if (otpBusy) return;

    const fullName = form.full_name.trim();
    const email = form.email.trim();

    if (fullName.length < 2) {
      setError("Enter your name before requesting an OTP.");
      return;
    }

    if (!email || !email.includes("@")) {
      setError("Enter a valid email address before requesting an OTP.");
      return;
    }

    if (!csrfToken) {
      setError("Security token is not ready. Refresh the page and try again.");
      return;
    }

    setOtpBusy(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/react/api/support/contact/request-otp", {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
        },
        body: JSON.stringify({
          full_name: fullName,
          email,
          phone: form.phone,
          csrf_token: csrfToken,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as OtpResponse;

      if (payload.csrf_token) {
        setCsrfToken(payload.csrf_token);
      }

      if (!response.ok || payload.success !== true) {
        if (payload.retry_after_seconds) {
          setResendIn(Math.max(0, Number(payload.retry_after_seconds)));
        }

        throw new Error(
          payload.message || "Unable to send the verification OTP.",
        );
      }

      setOtp("");
      setOtpSent(true);
      setOtpVerified(false);
      setMaskedEmail(payload.masked_email || email);
      setOtpExpiryMinutes(payload.expiry_minutes || 5);
      setRemainingAttempts(
        typeof payload.max_attempts === "number" ? payload.max_attempts : null,
      );
      setResendIn(Math.max(0, Number(payload.retry_after_seconds || 0)));
      setNotice(payload.message || "Verification OTP sent successfully.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to send the verification OTP.",
      );
    } finally {
      setOtpBusy(false);
    }
  };

  const verifyOtp = async () => {
    if (otpBusy) return;

    const cleanOtp = otp.trim();

    if (!/^\d{6}$/.test(cleanOtp)) {
      setError("Enter the six-digit OTP sent to your email.");
      return;
    }

    setOtpBusy(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/react/api/support/contact/verify-otp", {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
        },
        body: JSON.stringify({
          otp: cleanOtp,
          csrf_token: csrfToken,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as OtpResponse;

      if (payload.csrf_token) {
        setCsrfToken(payload.csrf_token);
      }

      if (!response.ok || payload.success !== true) {
        if (typeof payload.remaining_attempts === "number") {
          setRemainingAttempts(payload.remaining_attempts);
        }

        if (
          payload.code === "otp_expired" ||
          payload.code === "maximum_attempts" ||
          payload.restart_required
        ) {
          setOtp("");
        }

        throw new Error(payload.message || "Unable to verify the OTP.");
      }

      setOtpVerified(true);
      setRemainingAttempts(null);
      setNotice(payload.message || "Email verified successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to verify the OTP.");
    } finally {
      setOtpBusy(false);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();

    if (busy) return;

    if (!otpVerified) {
      setError("Verify your email with the OTP before sending your message.");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/react/api/support/contact", {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
        },
        body: JSON.stringify({
          ...form,
          csrf_token: csrfToken,
        }),
      });

      const payload = (await response
        .json()
        .catch(() => ({}))) as ContactResponse;

      if (payload.csrf_token) {
        setCsrfToken(payload.csrf_token);
      }

      if (!response.ok || payload.success !== true) {
        if (
          payload.code === "email_verification_required" ||
          payload.code === "email_verification_mismatch"
        ) {
          setOtpVerified(false);
          setOtpSent(false);
          setOtp("");
          setMaskedEmail("");
        }

        throw new Error(payload.message || "Unable to send your message.");
      }

      setNotice(
        `${payload.message || "Your message has been received."}${
          payload.contact_number ? ` Reference: ${payload.contact_number}` : ""
        }`,
      );

      setForm((current) => ({
        ...current,
        subject: "",
        message: "",
      }));

      // Verification is one-time. A fresh OTP is required for the next Contact Us submission.
      setOtp("");
      setOtpSent(false);
      setOtpVerified(false);
      setMaskedEmail("");
      setRemainingAttempts(null);
      setResendIn(0);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to send your message.",
      );
    } finally {
      setBusy(false);
    }
  };

  const nameError = Boolean(error && /name/i.test(error));
  const emailError = Boolean(error && /email/i.test(error) && !otpVerified);

  return (
    <main className="mr-contact-page">
      <div className="mr-contact-shell">
        <section className="mr-contact-support" aria-labelledby="mr-contact-heading">
          <div className="mr-contact-eyebrow">
            <span className="mr-contact-eyebrow-line" aria-hidden="true" />
            <span>Support</span>
          </div>

          <h1 id="mr-contact-heading" className="mr-contact-title">
            How can we help?
          </h1>

          <p className="mr-contact-desc">
            Send us a message and our team will get back to you.
          </p>

          <div className="mr-contact-illustration">
            <img
              className="mr-contact-illustration-img"
              src={supportIllustration}
              alt="Mana Rover customer support representative"
            />
          </div>
        </section>

        <section className="mr-contact-panel" aria-label="Contact support form">
          <form className="mr-contact-form" onSubmit={submit}>
            <div className="mr-contact-field">
              <label className="mr-contact-label" htmlFor="contact-name">
                Name
              </label>
              <div className={`mr-contact-input-wrap ${nameError ? "is-error" : ""}`}>
                <span className="mr-contact-input-icon" aria-hidden="true">
                  <User size={16} strokeWidth={1.8} />
                </span>
                <input
                  id="contact-name"
                  className="mr-contact-input"
                  required
                  placeholder="Your name"
                  value={form.full_name}
                  onChange={(event) => updateField("full_name", event.target.value)}
                />
              </div>
            </div>

            <div className="mr-contact-field">
              <label className="mr-contact-label" htmlFor="contact-email">
                Email
              </label>
              <div className="mr-contact-email-row">
                <div className={`mr-contact-input-wrap ${emailError ? "is-error" : ""}`}>
                  <span className="mr-contact-input-icon" aria-hidden="true">
                    <Mail size={16} strokeWidth={1.8} />
                  </span>
                  <input
                    id="contact-email"
                    className="mr-contact-input"
                    required
                    type="email"
                    disabled={otpSent}
                    placeholder="name@example.com"
                    value={form.email}
                    onChange={(event) => updateField("email", event.target.value)}
                  />
                </div>

                {!otpSent ? (
                  <motion.button
                    className="mr-contact-otp-send-btn"
                    type="button"
                    disabled={otpBusy || !csrfToken}
                    onClick={() => void requestOtp()}
                    whileTap={shouldReduceMotion ? undefined : { scale: 0.99 }}
                  >
                    {otpBusy ? "Sending…" : "Send OTP"}
                  </motion.button>
                ) : null}
              </div>
            </div>

            <AnimatePresence initial={false}>
              {otpSent && !otpVerified ? (
                <motion.div
                  key="contact-otp-panel"
                  className="mr-contact-otp-panel"
                  initial={shouldReduceMotion ? false : { opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={shouldReduceMotion ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                >
                  <div className="mr-contact-otp-head">
                    <strong>Verify your email</strong>
                    <small>
                      Enter the six-digit OTP sent to {maskedEmail || form.email}. It
                      expires in {otpExpiryMinutes} minute
                      {otpExpiryMinutes === 1 ? "" : "s"}.
                      {remainingAttempts !== null
                        ? ` ${remainingAttempts} attempt${
                            remainingAttempts === 1 ? "" : "s"
                          } remaining.`
                        : ""}
                    </small>
                  </div>

                  <div className="mr-contact-otp-row">
                    <input
                      className="mr-contact-otp-input"
                      aria-label="Six-digit email OTP"
                      autoComplete="one-time-code"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="000000"
                      value={otp}
                      onChange={(event) =>
                        setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))
                      }
                    />

                    <motion.button
                      className="mr-contact-otp-send-btn"
                      type="button"
                      disabled={otpBusy || otp.length !== 6}
                      onClick={() => void verifyOtp()}
                      whileTap={shouldReduceMotion ? undefined : { scale: 0.99 }}
                    >
                      {otpBusy ? "Verifying…" : "Verify OTP"}
                    </motion.button>
                  </div>

                  <div className="mr-contact-otp-actions">
                    <button
                      className="mr-contact-outline-btn"
                      type="button"
                      disabled={otpBusy || resendIn > 0}
                      onClick={() => void requestOtp()}
                    >
                      {resendIn > 0 ? `Resend in ${resendIn}s` : "Resend OTP"}
                    </button>

                    <button
                      className="mr-contact-outline-btn"
                      type="button"
                      disabled={otpBusy}
                      onClick={resetEmailVerification}
                    >
                      Change email
                    </button>
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>

            {otpVerified ? (
              <div className="mr-contact-verified" role="status">
                <span className="mr-contact-verified-status">
                  <CheckCircle2 size={16} strokeWidth={2} aria-hidden="true" />
                  Email verified: {maskedEmail || form.email}
                </span>

                <button
                  className="mr-contact-outline-btn"
                  type="button"
                  onClick={resetEmailVerification}
                >
                  Change email
                </button>
              </div>
            ) : null}

            <div className="mr-contact-field mr-contact-field--full">
              <label className="mr-contact-label" htmlFor="contact-phone">
                Phone
              </label>
              <div className="mr-contact-input-wrap">
                <span className="mr-contact-input-icon" aria-hidden="true">
                  <Phone size={16} strokeWidth={1.8} />
                </span>
                <input
                  id="contact-phone"
                  className="mr-contact-input"
                  placeholder="Enter your phone number"
                  value={form.phone}
                  onChange={(event) => updateField("phone", event.target.value)}
                />
              </div>
            </div>

            <div className="mr-contact-field mr-contact-field--full">
              <label className="mr-contact-label" htmlFor="contact-subject">
                Subject
              </label>
              <div className="mr-contact-input-wrap">
                <span className="mr-contact-input-icon" aria-hidden="true">
                  <Tag size={16} strokeWidth={1.8} />
                </span>
                <input
                  id="contact-subject"
                  className="mr-contact-input"
                  required
                  placeholder="What is this about?"
                  value={form.subject}
                  onChange={(event) => updateField("subject", event.target.value)}
                />
              </div>
            </div>

            <div className="mr-contact-field mr-contact-field--full">
              <label className="mr-contact-label" htmlFor="contact-message">
                Message
              </label>
              <div className="mr-contact-input-wrap mr-contact-textarea-wrap">
                <span className="mr-contact-input-icon" aria-hidden="true">
                  <MessageSquare size={16} strokeWidth={1.8} />
                </span>
                <textarea
                  id="contact-message"
                  className="mr-contact-textarea"
                  required
                  minLength={10}
                  placeholder="Write your message here..."
                  value={form.message}
                  onChange={(event) => updateField("message", event.target.value)}
                />
              </div>
            </div>

            <p className="mr-contact-note">
              Email OTP verification is required for every new Contact Us submission.
              This page remains available without logging in.
            </p>

            {notice ? (
              <div className="mr-contact-alert" role="status">
                {notice}
              </div>
            ) : null}

            {error ? (
              <div className="mr-contact-alert is-error" role="alert">
                {error}
              </div>
            ) : null}

            <motion.button
              className="mr-contact-submit"
              disabled={busy || !csrfToken || !otpVerified}
              type="submit"
              whileTap={
                shouldReduceMotion || busy || !csrfToken || !otpVerified
                  ? undefined
                  : { scale: 0.99 }
              }
            >
              {busy ? (
                "Sending…"
              ) : otpVerified ? (
                <>
                  <span>Send Message</span>
                  <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
                </>
              ) : (
                <>
                  <span>Verify Email to Continue</span>
                  <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
                </>
              )}
            </motion.button>
          </form>
        </section>
      </div>
    </main>
  );
}
