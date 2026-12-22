import { expect, test } from "vitest";
import { findEvidence, readParts } from "./evidence";
import { EMAIL } from "./test-api";

const marked = (snippets: ReturnType<typeof findEvidence>) =>
  snippets.flatMap(({ pieces }) => pieces.filter((p) => p.marked).map((p) => p.text));

test("finds pressure words in the text, also across a line break", () => {
  const finding = {
    name: "urgency_language",
    severity: "medium" as const,
    detail: "pressure words: verify your account, suspended",
  };
  const parts = [
    { label: "Text", text: "Please verify your\naccount or it gets suspended." },
  ];

  const snippets = findEvidence(finding, parts, []);

  expect(snippets).toHaveLength(1);
  expect(marked(snippets)).toEqual(["verify your\naccount", "suspended"]);
});

test("far apart hits get their own shortened snippet", () => {
  const finding = { name: "x", severity: "low" as const, detail: "a.com and b.com" };
  const parts = [{ label: "Text", text: "a.com" + " word".repeat(60) + " b.com" }];

  const snippets = findEvidence(finding, parts, []);

  expect(snippets).toHaveLength(2);
  expect(snippets[0].pieces.at(-1)?.text).toMatch(/…$/);
  expect(snippets[1].pieces[0].text).toBe("…");
});

test("symbols in the evidence are not read as a pattern", () => {
  const finding = {
    name: "x",
    severity: "low" as const,
    detail: "goes to evil.com/(a+)+",
  };

  expect(findEvidence(finding, [{ label: "Link", text: "evilXcom" }], [])).toEqual([]);
});

test("reads headers and the visible text of an html email", async () => {
  const raw =
    "Reply-To: x@evil.ru\nContent-Type: text/html\n\n<style>p{}</style><p>Hello</p><script>bad()</script>";

  const parts = await readParts(raw, EMAIL);
  const text = (label: string) => parts.find((part) => part.label === label)?.text;

  expect(text("Reply-To")).toBe("x@evil.ru");
  expect(text("Text")).toContain("Hello");
  expect(text("Text")).not.toContain("bad()");
});
