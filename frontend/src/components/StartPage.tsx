import { useEffect, useEffectEvent, useRef, type FormEvent } from "react";
import { SAMPLES } from "../samples";
import type { Step } from "../scene/Scene";
import { Tour } from "./Tour";

interface Props {
  hidden: boolean;
  busy: boolean;
  error: string;
  onText(text: string): void;
  onFile(file: File): void;
  onSample(key: string): void;
  // the part of the page in the middle of the screen
  onStep(step: Step): void;
}

export function StartPage(props: Props) {
  const { hidden, busy, error, onText, onFile, onSample, onStep } = props;
  const page = useRef<HTMLElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);

  const report = useEffectEvent(onStep);
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const middle = entries.find((entry) => entry.isIntersecting);
        if (middle) report((middle.target as HTMLElement).dataset.step as Step);
      },
      { rootMargin: "-50% 0px" },
    );
    page.current!.querySelectorAll("section").forEach((part) => observer.observe(part));
    return () => observer.disconnect();
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    onText(text.current!.value);
  }

  const classes = ["intro", hidden && "gone", busy && "busy"];
  return (
    <main ref={page} className="start" inert={hidden}>
      <section className="hero" data-step="top">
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
        <button
          className="more"
          hidden={hidden}
          onClick={() => page.current!.querySelector(".tour section")!.scrollIntoView()}
        >
          See how it works <span aria-hidden="true">↓</span>
        </button>
      </section>
      <div className="tour" hidden={hidden}>
        <Tour onCaught={() => onStep("caught")} onAnalyze={onText} />
      </div>
    </main>
  );
}
