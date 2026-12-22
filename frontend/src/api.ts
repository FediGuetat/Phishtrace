const API = import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8000";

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

export function postEmail(raw: RawEmail, explain = false): Promise<EmailResponse> {
  return post("/analyze" + (explain ? "?explanation=true" : ""), raw, "message/rfc822");
}

export function postUrl(url: string): Promise<UrlResponse> {
  return post("/analyze/url", JSON.stringify({ url }), "application/json");
}

async function post<T>(path: string, body: RawEmail, type: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(API + path, {
      method: "POST",
      body,
      headers: { "Content-Type": type },
    });
  } catch {
    throw Error("The analyzer is not running on port 8000. Start it, then try again.");
  }
  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;
  throw Error(
    typeof data.detail === "string"
      ? "Not analyzed: " + data.detail
      : `The analyzer failed with error ${response.status}.`,
  );
}
