import {
  postEmail,
  postUrl,
  type EmailLink,
  type Finding,
  type Level,
  type RawEmail,
} from "./api";
import { findEvidence, readParts, type EmailPart, type Snippet } from "./evidence";
import { TITLES } from "./labels";

const SEVERITY_ORDER = { high: 0, medium: 1, low: 2 };
const MAX_TRACES = 3;

export interface Mark extends Finding {
  title: string;
  evidence: Snippet[];
}

// a place the email leads to, drawn as a thread out of the print
export interface Trace {
  target: string;
  bad: boolean;
}

export interface Result {
  score: number;
  level: Level;
  summary: string;
  verifiedSender: boolean;
  marks: Mark[];
  noMarksNote: string;
  traces: Trace[];
  seed: number;
}

export async function analyzeEmail(raw: RawEmail): Promise<Result> {
  const data = await postEmail(raw);
  const parts = await readParts(raw, data);
  const wording = Math.round(data.probability * 100);
  const sender = data.sender || "an unknown sender";
  const noSender = data.sender
    ? ""
    : " No sender was found, so the sender checks could not run.";
  // the api lowers the score of a real sender and of a very short email
  const lowered = wording > data.score;
  const reason = data.verified_sender
    ? " The wording looks a bit like phishing, but the sender is real."
    : " The email is too short to judge by its wording.";
  return {
    score: data.score,
    level: data.level,
    summary: `"${data.subject || "No subject"}" from ${sender}. Wording is ${wording}% like phishing.${noSender}`,
    verifiedSender: data.verified_sender,
    marks: toMarks(data.findings, parts, data.attachments),
    noMarksNote:
      data.level !== "low"
        ? "No rule found a trick. The score comes from the wording alone."
        : "None of the rules found a trick." + (lowered ? reason : ""),
    traces: findTraces(data.links, data.findings),
    seed: hash(typeof raw === "string" ? raw : new TextDecoder().decode(raw)),
  };
}

export async function analyzeLink(url: string): Promise<Result> {
  const data = await postUrl(url);
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(url);
  const link = { text: url, url: hasScheme ? url : "http://" + url };
  return {
    score: data.score,
    level: data.level,
    summary: url,
    verifiedSender: false,
    marks: toMarks(data.findings, [{ label: "Link", text: url }], []),
    noMarksNote: "None of the rules found a trick.",
    traces: findTraces([link], data.findings),
    seed: hash(url),
  };
}

export async function fetchReport(raw: RawEmail): Promise<string> {
  const { explanation } = await postEmail(raw, true);
  if (!explanation) throw Error("the api sent no explanation");
  const reasons = explanation.reasons.map((reason) => "• " + reason);
  return [explanation.summary, ...reasons, explanation.advice].join("\n\n");
}

function toMarks(findings: Finding[], parts: EmailPart[], files: string[]): Mark[] {
  return findings
    .toSorted((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])
    .map((finding) => ({
      ...finding,
      title: TITLES[finding.name] ?? finding.name,
      evidence: findEvidence(finding, parts, files),
    }));
}

function findTraces(links: EmailLink[], findings: Finding[]): Trace[] {
  const reply = findings.find((finding) => finding.name === "reply_to_mismatch");
  const replyDomain = reply?.detail.match(/\S+\.\S+/)?.[0] ?? "";
  const hosts = links.map(({ url }) => URL.parse(url)?.hostname ?? "");
  const targets = [...new Set([replyDomain, ...hosts])].filter(Boolean);
  return targets.slice(0, MAX_TRACES).map((target) => ({
    target: target.length > 40 ? target.slice(0, 39) + "…" : target,
    bad: findings.some(({ detail }) => detail.includes(target.replace(/^www\./, ""))),
  }));
}

// the same email always gives the same number and so the same fingerprint
export function hash(text: string): number {
  let value = 2166136261;
  for (const char of text) {
    value = Math.imul(value ^ char.charCodeAt(0), 16777619);
  }
  return value >>> 0;
}
