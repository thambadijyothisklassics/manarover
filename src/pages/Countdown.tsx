import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Apple,
  Citrus,
  Milk,
  Sparkles,
  ArrowRight,
} from "lucide-react";
import "../styles/countdown-page.css";

const Countdown: React.FC = () => {
  const navigate = useNavigate();

  const [count, setCount] = useState(10);
  const [started, setStarted] = useState(false);
  const [isLive, setIsLive] = useState(false);

  const audioContextRef = useRef<AudioContext | null>(null);

  const createAudioContext = () => {
    try {
      const AudioContextClass =
        window.AudioContext ||
        (
          window as typeof window & {
            webkitAudioContext?: typeof AudioContext;
          }
        ).webkitAudioContext;

      if (!AudioContextClass) return null;

      if (!audioContextRef.current) {
        audioContextRef.current = new AudioContextClass();
      }

      return audioContextRef.current;
    } catch {
      return null;
    }
  };

  const playTickSound = () => {
    try {
      const audioContext = createAudioContext();

      if (!audioContext) return;

      if (audioContext.state === "suspended") {
        audioContext.resume();
      }

      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();

      oscillator.type = "sine";

      oscillator.frequency.setValueAtTime(
        count === 1 ? 720 : 520,
        audioContext.currentTime
      );

      gainNode.gain.setValueAtTime(
        0.0001,
        audioContext.currentTime
      );

      gainNode.gain.exponentialRampToValueAtTime(
        0.08,
        audioContext.currentTime + 0.02
      );

      gainNode.gain.exponentialRampToValueAtTime(
        0.0001,
        audioContext.currentTime + 0.18
      );

      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);

      oscillator.start();
      oscillator.stop(audioContext.currentTime + 0.2);
    } catch (error) {
      console.log("Countdown sound unavailable", error);
    }
  };

  const playLaunchSound = () => {
    try {
      const audioContext = createAudioContext();

      if (!audioContext) return;

      if (audioContext.state === "suspended") {
        audioContext.resume();
      }

      const frequencies = [440, 554, 659, 880];

      frequencies.forEach((frequency, index) => {
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();

        const startTime =
          audioContext.currentTime + index * 0.08;

        oscillator.type = "sine";

        oscillator.frequency.setValueAtTime(
          frequency,
          startTime
        );

        gainNode.gain.setValueAtTime(
          0.0001,
          startTime
        );

        gainNode.gain.exponentialRampToValueAtTime(
          0.12,
          startTime + 0.03
        );

        gainNode.gain.exponentialRampToValueAtTime(
          0.0001,
          startTime + 0.35
        );

        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);

        oscillator.start(startTime);
        oscillator.stop(startTime + 0.4);
      });
    } catch (error) {
      console.log("Launch sound unavailable", error);
    }
  };

  const startCountdown = () => {
    if (started) return;

    const audioContext = createAudioContext();

    if (audioContext?.state === "suspended") {
      audioContext.resume();
    }

    setStarted(true);
  };

  useEffect(() => {
    if (!started) return;

    if (count <= 0) {
      setIsLive(true);

      playLaunchSound();

      const redirectTimer = window.setTimeout(() => {
        navigate("/");
      }, 3000);

      return () => {
        window.clearTimeout(redirectTimer);
      };
    }

    playTickSound();

    const timer = window.setTimeout(() => {
      setCount((previous) => previous - 1);
    }, 1000);

    return () => {
      window.clearTimeout(timer);
    };
  }, [started, count]);

  return (
    <>

      <main className="countdown-page">
        <div className="countdown-container">
          <div className="countdown-brand">
            <div className="countdown-brand-mark">
              <Apple />
            </div>

            <div className="countdown-brand-name">
              Mana Rover <span>Fresh Living</span>
            </div>
          </div>

          <div className="countdown-content">
            <div className="countdown-eyebrow">
              <span className="countdown-eyebrow-dot" />
              Something Fresh Is Arriving
            </div>

            <h1 className="countdown-title">
              A Fresher Way
              <br />
              Is Almost Here.
            </h1>

            <p className="countdown-description">
              Fresh produce, daily essentials, and fast local delivery
              — all coming together in one Mana Rover experience.
            </p>

            <div className="countdown-visual">
              <div className="countdown-ring" />

              <div className="countdown-number-wrap">
                <span className="countdown-number">
                  {count}
                </span>
              </div>

              <div className="countdown-fruit one">
                <Apple />
              </div>

              <div className="countdown-fruit two">
                <Citrus />
              </div>

              <div className="countdown-fruit three">
                <Milk />
              </div>

              <div className="countdown-fruit four">
                <Sparkles />
              </div>
            </div>

            <div className="countdown-status">
              {count > 0
                ? started
                  ? "Launching in..."
                  : "Ready to launch"
                : "Welcome to Mana Rover"}
            </div>

            {!started && (
              <button
                type="button"
                className="countdown-start"
                onClick={startCountdown}
              >
                Start the journey
                <ArrowRight />
              </button>
            )}
          </div>

          <div className="countdown-footer">
            Freshness • Speed • Everyday
          </div>
        </div>

        {isLive && (
          <div className="countdown-live">
            <div className="countdown-live-content">
              <div className="countdown-live-icon">
                <Sparkles />
              </div>

              <div className="countdown-live-eyebrow">
                The wait is over
              </div>

              <h2 className="countdown-live-title">
                WE ARE <span>LIVE</span>
                <br />
                NOW.
              </h2>

              <p className="countdown-live-description">
                Fresh produce, groceries, and everyday essentials are now
                ready for you on Mana Rover.
              </p>

              <div className="countdown-live-line" />
            </div>
          </div>
        )}
      </main>
    </>
  );
};

export default Countdown;
