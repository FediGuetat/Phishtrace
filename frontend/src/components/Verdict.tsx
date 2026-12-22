import { useState, type ReactNode } from "react";
import type { Result } from "../analysis";
import { LEVELS } from "../labels";
import { MarkItem } from "./MarkItem";

interface Props {
  result: Result;
  visible: boolean;
  openMark: number;
  onOpenMark(mark: number): void;
  onHoverMark(mark: number): void;
  onAgain(): void;
  // missing when there is no animation
  onReplay?(): void;
  children: ReactNode;
}

export function Verdict(props: Props) {
  const { result, visible, openMark, children } = props;
  const [copyLabel, setCopyLabel] = useState("Copy result");
  const { word, color, advice } = LEVELS[result.level];

  async function copy() {
    const marks = result.marks.map((mark) => `- ${mark.title}: ${mark.detail}`);
    const title = `Phishtrace: ${word}, ${result.score}/100`;
    try {
      const lines = [title, result.summary, ...marks, advice];
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopyLabel("Copied");
    } catch {
      setCopyLabel("Copy failed");
    }
    setTimeout(() => setCopyLabel("Copy result"), 1500);
  }

  return (
    <aside className={visible ? "verdict on" : "verdict"} inert={!visible}>
      <h2 className="level" style={{ color }}>
        {word}
      </h2>
      <div className="score">
        <b>{result.score}</b>/ 100
      </div>
      <div className="bar">
        <div style={{ background: color, width: visible ? `${result.score}%` : 0 }} />
      </div>
      <p className="subj">{result.summary}</p>
      {result.verifiedSender && (
        <p className="proof">✓ Sender confirmed by the mail provider</p>
      )}
      <ul>
        {result.marks.map((mark, k) => (
          <MarkItem
            key={k}
            mark={mark}
            open={openMark === k}
            onToggle={() => props.onOpenMark(k)}
            onHover={(on) => props.onHoverMark(on ? k : -1)}
          />
        ))}
        {!result.marks.length && (
          <li>
            <i className="dot low" />
            <div>
              <strong>No marks found</strong>
              <span>{result.noMarksNote}</span>
            </div>
          </li>
        )}
      </ul>
      <p className="advice">{advice}</p>
      {children}
      <div className="row">
        <button className="btn main" onClick={props.onAgain}>
          Try another email
        </button>
        <button className="btn" onClick={copy}>
          {copyLabel}
        </button>
        {props.onReplay && (
          <button className="btn" onClick={props.onReplay}>
            Replay
          </button>
        )}
      </div>
    </aside>
  );
}
