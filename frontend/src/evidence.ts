import PostalMime from "postal-mime";
import type { EmailResponse, Finding, RawEmail } from "./api";

const CONTEXT = 50;

// one part of the email, like the subject, that a finding can point at
export interface EmailPart {
  label: string;
  text: string;
}

export interface Snippet {
  label: string;
  pieces: { text: string; marked: boolean }[];
}

interface Match extends EmailPart {
  start: number;
  end: number;
}

export async function readParts(
  raw: RawEmail,
  data: EmailResponse,
): Promise<EmailPart[]> {
  const mail = await PostalMime.parse(raw).catch(() => null);
  const header = (name: string) =>
    mail?.headers.find((h) => h.key === name)?.value ?? "";
  return [
    { label: "From", text: data.sender },
    { label: "Reply-To", text: header("reply-to") },
    { label: "Subject", text: data.subject },
    ...data.links.map(({ text, url }) => ({
      label: "Link",
      text: text && text !== url ? `${text} → ${url}` : url,
    })),
    ...data.attachments.map((name) => ({ label: "File", text: name })),
    { label: "Sender checks", text: header("authentication-results") },
    { label: "Text", text: mail?.text || htmlToText(mail?.html ?? "") },
  ];
}

function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script,style").forEach((element) => element.remove());
  return doc.body.textContent ?? "";
}

export function findEvidence(
  finding: Finding,
  parts: EmailPart[],
  files: string[],
): Snippet[] {
  const matches = termsOf(finding, files)
    .map((term) => findTerm(term, parts))
    .filter((match) => match !== undefined);
  return toSnippets(matches);
}

// the api names the evidence inside its sentence so pull it out of there
function termsOf(finding: Finding, files: string[]): string[] {
  const { name, detail } = finding;
  if (name === "urgency_language") {
    const words = detail.slice(detail.indexOf(":") + 1).split(",");
    return words.map((word) => word.trim());
  }
  if (name === "dangerous_attachment") {
    return files.filter((file) => detail.startsWith(file));
  }
  return detail.match(/[^\s,]+[.=][^\s,]+/g) ?? [];
}

function findTerm(term: string, parts: EmailPart[]): Match | undefined {
  const words = term
    .split(/\s+/)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  // a line break in the email may sit between two words
  const pattern = new RegExp(words.join("\\s+"), "i");
  for (const part of parts) {
    const match = pattern.exec(part.text);
    if (match) {
      return { ...part, start: match.index, end: match.index + match[0].length };
    }
  }
}

function toSnippets(matches: Match[]): Snippet[] {
  const boxes: { matches: Match[]; from: number; to: number }[] = [];
  for (const match of matches.toSorted((a, b) => a.start - b.start)) {
    const from = Math.max(0, match.start - CONTEXT);
    const to = Math.min(match.text.length, match.end + CONTEXT);
    // two hits close to each other share one snippet
    const near = boxes.find(
      ({ matches: [first], to }) =>
        first.label === match.label && first.text === match.text && from <= to,
    );
    if (near) {
      near.to = Math.max(near.to, to);
      near.matches.push(match);
    } else {
      boxes.push({ matches: [match], from, to });
    }
  }
  return boxes.map(({ matches, from, to }) => {
    const { label, text } = matches[0];
    const pieces = [{ text: from ? "…" : "", marked: false }];
    let position = from;
    for (const { start, end } of matches) {
      if (start < position) continue;
      pieces.push({ text: text.slice(position, start), marked: false });
      pieces.push({ text: text.slice(start, end), marked: true });
      position = end;
    }
    const rest = text.slice(position, to) + (to < text.length ? "…" : "");
    pieces.push({ text: rest, marked: false });
    return { label, pieces: pieces.filter((piece) => piece.text) };
  });
}
