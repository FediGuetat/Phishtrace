import { useEffect, useState } from "react";

const LETTERS_PER_SECOND = 70;

export type Report =
  { status: "loading" } | { status: "done"; text: string } | { status: "failed" };

interface Props {
  report: Report;
  // the text types itself out once the panel can be seen
  visible: boolean;
  animate: boolean;
  onRetry(): void;
}

export function AiReport({ report, visible, animate, onRetry }: Props) {
  const text = report.status === "done" ? report.text : "";
  const [typed, setTyped] = useState(0);

  useEffect(() => {
    if (!text || !visible || !animate) return;
    const start = performance.now();
    const timer = setInterval(() => {
      const letters = ((performance.now() - start) / 1000) * LETTERS_PER_SECOND;
      setTyped((typed) => Math.max(typed, letters));
      if (letters >= text.length) clearInterval(timer);
    }, 30);
    return () => clearInterval(timer);
  }, [text, visible, animate]);

  return (
    <section className="report">
      <h2>AI report</h2>
      {report.status === "loading" && <p role="status">Writing the report…</p>}
      {report.status === "done" && (
        <>
          <p aria-hidden="true">{animate ? text.slice(0, typed) : text}</p>
          <p className="sr">{text}</p>
        </>
      )}
      {report.status === "failed" && (
        <>
          <p role="status">
            Gemini did not answer. It may be busy, or the free daily limit is used up.
            The score above does not need it.
          </p>
          <button className="btn retry" onClick={onRetry}>
            Ask again
          </button>
        </>
      )}
    </section>
  );
}
