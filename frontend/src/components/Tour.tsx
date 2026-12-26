import { useState, type ReactNode } from "react";
import { TITLES } from "../labels";
import { QUIZ } from "../samples";

const TRICKS: { name: string; text: string; example: ReactNode }[] = [
  {
    name: "lookalike_domain",
    text: "One character is different. Your eye reads the brand and moves on.",
    example: (
      <>
        <span>Real</span> paypal.com
        <br />
        <span>Fake</span> paypa<mark>1</mark>.com
      </>
    ),
  },
  {
    name: "brand_impersonation",
    text: "Anyone can write any name. Only the address behind it counts.",
    example: (
      <>
        <span>From</span> PayPal Support &lt;help@<mark>account-check.example</mark>&gt;
      </>
    ),
  },
  {
    name: "link_mismatch",
    text: "The text shows one website. The link opens another.",
    example: (
      <>
        <span>Shows</span> www.paypal.com/login
        <br />
        <span>Opens</span> <mark>login-check.example</mark>/paypal
      </>
    ),
  },
  {
    name: "urgency_language",
    text: "Who is in a hurry does not check. That is the whole idea.",
    example: (
      <>
        Your <mark>account has been suspended</mark>. Confirm{" "}
        <mark>within 24 hours</mark>.
      </>
    ),
  },
];

// measured with train.py on emails that the model did not learn from
const JUDGES = [
  {
    name: "Rules",
    text: "Eight fixed checks for known tricks. Alone they catch 36 of 100 phishing emails, but they can always say why.",
  },
  {
    name: "Own model",
    text: "Learned the wording from 8,900 emails. Together with the rules it catches 98 of 100. It also warns about 17 of 100 real ones.",
  },
  {
    name: "AI report",
    text: "Explains the result in plain words. It never changes the score, so an email cannot talk its way out.",
  },
];

interface Props {
  onCaught(): void;
  onAnalyze(raw: string): void;
}

export function Tour({ onCaught, onAnalyze }: Props) {
  const [answer, setAnswer] = useState<"real" | "fake" | null>(null);

  function choose(answer: "real" | "fake") {
    setAnswer(answer);
    onCaught();
  }

  return (
    <>
      {TRICKS.map(({ name, text, example }, k) => (
        <section key={name} data-step={k}>
          <div className="card">
            <small>
              Trick {k + 1} of {TRICKS.length}
            </small>
            <h2>{TITLES[name]}</h2>
            <p>{text}</p>
            <div className="example">{example}</div>
          </div>
        </section>
      ))}
      <section data-step="split">
        <div className="card">
          <h2>Three look at every email.</h2>
          <ul className="judges">
            {JUDGES.map(({ name, text }) => (
              <li key={name}>
                <strong>{name}</strong>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <section data-step="judge">
        <div className="card">
          <h2>Your turn. Real or fake?</h2>
          <div className={answer ? "example mail solved" : "example mail"}>
            <span>From</span> Microsoft Account Team &lt;security@
            <mark>rnicrosoft.com</mark>&gt;
            <br />
            <span>Subject</span> New sign-in to your account
            <p>
              We noticed a new sign-in from Windows. If this was you, you can ignore
              this email. If not, check your recent activity:
            </p>
            <u>https://account.microsoft.com/activity</u>
            <br />
            <span>Opens</span> <mark>rnicrosoft.com</mark>/activity
          </div>
          {answer ? (
            <>
              <p role="status">
                <strong>
                  {answer === "fake" ? "Right, it is fake." : "It is fake."}
                </strong>{" "}
                The address starts with r and n, not with m. Side by side they look like
                one letter.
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
      </section>
    </>
  );
}
