import { useEffect, useRef } from "react";
import type { Mark } from "../analysis";

interface Props {
  mark: Mark;
  open: boolean;
  onToggle(): void;
  onHover(on: boolean): void;
}

export function MarkItem({ mark, open, onToggle, onHover }: Props) {
  const item = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (open) item.current?.scrollIntoView?.({ block: "nearest" });
  }, [open]);

  return (
    <li ref={item}>
      <i className={`dot ${mark.severity}`} />
      <div>
        <button
          className="find"
          aria-expanded={open}
          onClick={onToggle}
          onPointerEnter={() => onHover(true)}
          onPointerLeave={() => onHover(false)}
          onFocus={() => onHover(true)}
          onBlur={() => onHover(false)}
        >
          <strong>{mark.title}</strong>
          <span>{mark.detail}</span> <em>Show in email</em>
        </button>
        {open && (
          <div className="src">
            {mark.evidence.map(({ label, pieces }, i) => (
              <div key={i}>
                <b>{label}</b>
                {pieces.map(({ text, marked }, j) =>
                  marked ? <mark key={j}>{text}</mark> : text,
                )}
              </div>
            ))}
            {!mark.evidence.length &&
              "The exact place could not be found in the email text."}
          </div>
        )}
      </div>
    </li>
  );
}
