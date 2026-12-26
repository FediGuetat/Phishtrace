import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from "react";
import { TITLES } from "../labels";
import { SAMPLES } from "../samples";
import {
  canScroll,
  glide,
  makeWheelReader,
  placeCard,
  QUIZ_STEP,
  type Flight,
} from "../tour";
import { Tour } from "./Tour";
import { TRICK_CARDS } from "./Tricks";

const PARTS = [
  "Check an email",
  ...TRICK_CARDS.map(({ name }) => TITLES[name]),
  "How the score is made",
  "Real or fake?",
];

const KEYS: Record<string, number> = {
  ArrowDown: 1,
  ArrowUp: -1,
  PageDown: 1,
  PageUp: -1,
  Home: -QUIZ_STEP,
  End: QUIZ_STEP,
};

interface Props {
  hidden: boolean;
  busy: boolean;
  error: string;
  onText(text: string): void;
  onFile(file: File): void;
  onSample(key: string): void;
  animate: boolean;
  // where the visitor is on the flight and if the quiz is solved
  onFly(position: number, caught: boolean): void;
}

export function StartPage(props: Props) {
  const { hidden, busy, error, onText, onFile, onSample, onFly, animate } = props;
  const page = useRef<HTMLElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState(0);
  const caught = useRef(false);

  function goTo(step: number) {
    setStep(Math.min(QUIZ_STEP, Math.max(0, step)));
  }

  const move = useEffectEvent((flight: Flight, seconds: number) => {
    if (hidden && step) setStep(0);
    if (animate && !hidden) glide(flight, step, seconds);
    else Object.assign(flight, { position: hidden ? 0 : step, speed: 0 });
    onFly(flight.position, caught.current);
  });
  useEffect(() => {
    const cards = page.current!.querySelectorAll<HTMLElement>(".layer");
    const flight = { position: 0, speed: 0 };
    let last = performance.now();
    let frame = requestAnimationFrame(function next(now) {
      move(flight, Math.min(0.05, Math.max(0, now - last) / 1000));
      last = now;
      cards.forEach((card, i) => placeCard(card, i, flight.position - i));
      frame = requestAnimationFrame(next);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const stepBy = useEffectEvent((steps: number) => goTo(step + steps));
  useEffect(() => {
    if (hidden) return;
    const controller = new AbortController();
    const { signal } = controller;
    const readWheel = makeWheelReader();
    let startY = 0;
    let swipe: "new" | "page" | "done" = "done";

    function onWheel(event: WheelEvent) {
      // ctrl and wheel is zoom
      if (event.ctrlKey || canScroll(event.target, event.deltaY)) return;
      stepBy(readWheel(event.deltaY, event.timeStamp));
    }
    function onTouchStart(event: TouchEvent) {
      startY = event.touches[0].clientY;
      swipe = event.touches.length === 1 ? "new" : "done";
    }
    function onTouchMove(event: TouchEvent) {
      const travel = startY - event.touches[0].clientY;
      if (swipe === "new" && travel) {
        swipe = canScroll(event.target, travel) ? "done" : "page";
      }
      if (swipe !== "page") return;
      if (event.cancelable) event.preventDefault();
      if (Math.abs(travel) < 40) return;
      swipe = "done";
      stepBy(Math.sign(travel));
    }
    function onKey(event: KeyboardEvent) {
      const steps = KEYS[event.key];
      const shortcut = event.ctrlKey || event.metaKey || event.altKey;
      const typing = event.target instanceof HTMLTextAreaElement;
      if (!steps || shortcut || typing || event.repeat) return;
      if (canScroll(event.target, steps)) return;
      event.preventDefault();
      stepBy(steps);
    }
    addEventListener("wheel", onWheel, { signal, passive: true });
    addEventListener("touchstart", onTouchStart, { signal, passive: true });
    addEventListener("touchmove", onTouchMove, { signal, passive: false });
    addEventListener("keydown", onKey, { signal });
    return () => controller.abort();
  }, [hidden]);

  function submit(event: FormEvent) {
    event.preventDefault();
    onText(text.current!.value);
  }

  const classes = ["intro", hidden && "gone", busy && "busy"];
  return (
    <main ref={page} className="start" inert={hidden}>
      <div className="stage">
        <section className="layer">
          <div className={classes.filter(Boolean).join(" ")}>
            <h1>Every email leaves a trace.</h1>
            <p>
              Phishtrace reads an email like a crime scene: the sender, the links, the
              words. Every trick leaves a mark on its fingerprint.
            </p>
            <form className="own" onSubmit={submit}>
              <textarea
                ref={text}
                aria-label="Email source or link"
                spellCheck={false}
                placeholder="Paste a full email or a single link. In Gmail: open the email, three dots, Show original, copy everything."
              />
              <div className="row">
                <button className="btn main">Analyze</button>
                <button
                  className="btn"
                  type="button"
                  onClick={() => file.current!.click()}
                >
                  Choose .eml file
                </button>
              </div>
              <input
                ref={file}
                type="file"
                accept=".eml,message/rfc822"
                aria-label="Email file"
                hidden
                onChange={(event) => {
                  const chosen = event.target.files?.[0];
                  if (chosen) onFile(chosen);
                  // so the same file can be chosen again
                  event.target.value = "";
                }}
              />
            </form>
            <p className={error ? "status bad" : "status"} role="status">
              {error || (busy && "Analyzing…")}
            </p>
            <div className="picks">
              <span>Or try one:</span>
              {Object.entries(SAMPLES).map(([key, { label }]) => (
                <button key={key} className="pick" onClick={() => onSample(key)}>
                  {label}
                </button>
              ))}
            </div>
            <div className="note">
              The score is made on this computer. The AI report is written by Google
              Gemini, so each email is also sent to Google, which may use it to improve
              its products. Links are not sent.
            </div>
          </div>
          <button className="more" hidden={hidden} onClick={() => goTo(1)}>
            See how it works <span aria-hidden="true">↓</span>
          </button>
        </section>
        <Tour onCaught={() => (caught.current = true)} onAnalyze={onText} />
        <nav className="rail" aria-label="Parts of this page" hidden={hidden}>
          {PARTS.map((part, i) => (
            <button
              key={part}
              title={part}
              aria-label={part}
              aria-current={step === i ? "step" : undefined}
              onClick={() => goTo(i)}
            />
          ))}
        </nav>
      </div>
    </main>
  );
}
