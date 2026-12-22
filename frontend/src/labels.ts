import type { Level } from "./api";

export const TITLES: Record<string, string> = {
  brand_impersonation: "Fake sender name",
  lookalike_domain: "Lookalike domain",
  reply_to_mismatch: "Replies go elsewhere",
  urgency_language: "Pressure words",
  suspicious_url: "Hidden link target",
  link_mismatch: "Link lies about its target",
  dangerous_attachment: "Dangerous file",
  auth_failure: "Sender checks failed",
};

export const LEVELS: Record<Level, { word: string; color: string; advice: string }> = {
  high: {
    word: "High risk",
    color: "var(--red)",
    advice:
      "Do not click or reply. Delete it, or report it to the company it pretends to be, through their real website.",
  },
  medium: {
    word: "Be careful",
    color: "var(--amber)",
    advice:
      "Check the sender on the company's real website before you click or pay anything.",
  },
  low: {
    word: "Looks clean",
    color: "var(--mint)",
    advice: "Nothing strong was found. Still be careful with links you did not expect.",
  },
};
