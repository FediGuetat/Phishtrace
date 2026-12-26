import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from "react";
import { TITLES } from "../labels";
import { SAMPLES } from "../samples";
import { placeCard, QUIZ_STEP, restAtSteps } from "../tour";
import { Tour } from "./Tour";
import { TRICK_CARDS } from "./Tricks";

const PARTS = [
  "Check an email",
  ...TRICK_CARDS.map(({ name }) => TITLES[name]),
  "How the score is made",
  "Real or fake?",
];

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

  const fly = useEffectEvent((position: number) => {
    onFly(position, caught.current);
    setStep(Math.round(position));
  });
  useEffect(() => {
    const cards = page.current!.querySelectorAll<HTMLElement>(".layer");
    let position = 0;
    let last = performance.now();
    let frame = requestAnimationFrame(function move(now) {
      const goal = hidden ? 0 : scrollY / stepHeight(page.current!);
      // the wheel jumps so the flight follows it softly
      const follow = animate && !hidden ? 1 - Math.exp((last - now) / 160) : 1;
      position += (Math.min(QUIZ_STEP, goal) - position) * follow;
      last = now;
      const rested = animate ? restAtSteps(position) : Math.round(position);
      cards.forEach((card, i) => placeCard(card, i, rested - i));
      fly(rested);
      frame = requestAnimationFrame(move);
    });
    return () => cancelAnimationFrame(frame);
  }, [hidden, animate]);

  function goTo(step: number) {
    const top = step * stepHeight(page.current!);
    scrollTo({ top, behavior: animate ? "smooth" : "instant" });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    onText(text.current!.value);
  }

  const classes = ["intro", hidden && "gone", busy && "busy"];
  return (
    <main ref={page} className={hidden ? "start" : "start tall"} inert={hidden}>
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

function stepHeight(page: HTMLElement): number {
  return (page.offsetHeight - innerHeight) / QUIZ_STEP || 1;
}
