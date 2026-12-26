import { QUIZ, SAMPLES } from "./samples";
import saved from "./saved-results.json";
import { API, waitForServer } from "./server";

export type Level = "low" | "medium" | "high";
export type RawEmail = string | ArrayBuffer;

export interface Finding {
  name: string;
  severity: Level;
  detail: string;
}

export interface EmailLink {
  text: string;
  url: string;
}

export interface Explanation {
  summary: string;
  reasons: string[];
  advice: string;
}

export interface EmailResponse {
  score: number;
  level: Level;
  probability: number;
  verified_sender: boolean;
  sender: string;
  subject: string;
  findings: Finding[];
  links: EmailLink[];
  attachments: string[];
  explanation: Explanation | null;
}

export type UrlResponse = Pick<EmailResponse, "score" | "level" | "findings">;

// real answers of the api so the examples work while the server still sleeps
// copy them again after training a new model
const SAVED = new Map<RawEmail, EmailResponse>([
  [SAMPLES.paypal.raw, saved.paypal as EmailResponse],
  [SAMPLES.dhl.raw, saved.dhl as EmailResponse],
  [SAMPLES.lunch.raw, saved.lunch as EmailResponse],
  [QUIZ, saved.quiz as EmailResponse],
]);

export async function postEmail(
  raw: RawEmail,
  explain = false,
): Promise<EmailResponse> {
  const known = SAVED.get(raw);
  if (known && !explain) return known;
  return post("/analyze" + (explain ? "?explanation=true" : ""), raw, "message/rfc822");
}

export function postUrl(url: string): Promise<UrlResponse> {
  return post("/analyze/url", JSON.stringify({ url }), "application/json");
}

async function post<T>(path: string, body: RawEmail, type: string): Promise<T> {
  await waitForServer();
  let response: Response;
  try {
    response = await fetch(API + path, {
      method: "POST",
      body,
      headers: { "Content-Type": type },
    });
  } catch {
    throw Error("The analyzer does not answer. Try again in a minute.");
  }
  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;
  throw Error(
    typeof data.detail === "string"
      ? "Not analyzed: " + data.detail
      : `The analyzer failed with error ${response.status}.`,
  );
}
