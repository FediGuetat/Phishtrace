import { useState } from "react";
import { TITLES } from "../labels";
import { QUIZ } from "../samples";
import { TRICK_CARDS } from "./Tricks";

// measured with train.py on emails that the model did not learn from
const JUDGES = [
  {
    name: "Rules",
    number: "36 of 100",
    text: "The eight checks you just saw. Alone they catch 36 of 100 phishing emails, but they can always say exactly why.",
  },
  {
    name: "Own model",
    number: "98 of 100",
    text: "Learned from 8,900 emails which words phishing uses. Together with the rules it catches 98 of 100. The price: it also warns about 17 of 100 real ones.",
  },
  {
    name: "AI report",
    number: "0 points",
    text: "Explains the result in plain words. It never changes the score, so an email cannot talk its way out.",
  },
];

interface Props {
  onCaught(): void;
  onAnalyze(raw: string): void;
}

export function Tour({ onCaught, onAnalyze }: Props) {
  return (
    <>
      {TRICK_CARDS.map(({ name, points, text, example, check, advice }, k) => (
        <section key={name} className={k % 2 ? "layer" : "layer right"}>
          <div className="card">
            <small>
              Trick {k + 1} of {TRICK_CARDS.length} · {points}
            </small>
            <h2>{TITLES[name]}</h2>
            <p>{text}</p>
            <div className="example">{example}</div>
            <dl>
              <dt>Phishtrace</dt>
              <dd>{check}</dd>
              <dt>You</dt>
              <dd>{advice}</dd>
            </dl>
          </div>
        </section>
      ))}
      <section className="layer right">
        <div className="card">
          <small>How the score is made</small>
          <h2>Three look at every email.</h2>
          <ul className="judges">
            {JUDGES.map(({ name, number, text }) => (
              <li key={name}>
                <strong>{name}</strong>
                <b>{number}</b>
                <p>{text}</p>
              </li>
            ))}
          </ul>
          <p className="sum">
            The higher score of rules and model wins. From 25 points it says be careful,
            from 60 high risk.
          </p>
        </div>
      </section>
      <section className="layer">
        <Quiz onCaught={onCaught} onAnalyze={onAnalyze} />
      </section>
    </>
  );
}

function Quiz({ onCaught, onAnalyze }: Props) {
  const [answer, setAnswer] = useState<"real" | "fake" | null>(null);

  function choose(answer: "real" | "fake") {
    setAnswer(answer);
    onCaught();
  }

  return (
    <div className="card">
      <small>Your turn</small>
      <h2>Real or fake?</h2>
      <div className={answer ? "example mail solved" : "example mail"}>
        <span>From</span> Microsoft Account Team &lt;security@
        <mark>rnicrosoft.com</mark>&gt;
        <br />
        <span>Subject</span> New sign-in to your account
        <p>
          We noticed a new sign-in from Windows. If this was you, you can ignore this
          email. If not, check your recent activity:
        </p>
        <u>https://account.microsoft.com/activity</u>
        <br />
        <span>Opens</span> <mark>rnicrosoft.com</mark>/activity
      </div>
      {answer ? (
        <>
          <p role="status">
            <strong>{answer === "fake" ? "Right, it is fake." : "It is fake."}</strong>{" "}
            The address starts with r and n, not with m. Side by side they look like one
            letter. That is three tricks in one email: name, domain and link.
          </p>
          <button className="btn main" onClick={() => onAnalyze(QUIZ)}>
            See the full analysis
          </button>
        </>
      ) : (
        <div className="row">
          <button className="btn" onClick={() => choose("real")}>
            Real
          </button>
          <button className="btn" onClick={() => choose("fake")}>
            Fake
          </button>
        </div>
      )}
    </div>
  );
}
