import { expect, test, vi } from "vitest";
import { analyzeEmail, analyzeLink, fetchReport, hash } from "./analysis";
import { EMAIL, stubApi } from "./test-api";

test("puts the strongest finding first and gives it a title", async () => {
  stubApi({
    ...EMAIL,
    findings: [
      { name: "urgency_language", severity: "low", detail: "words: now" },
      { name: "brand_impersonation", severity: "high", detail: "not paypal.com" },
    ],
  });

  const { marks } = await analyzeEmail("Subject: hi\n\nnow");

  expect(marks.map((mark) => mark.title)).toEqual([
    "Fake sender name",
    "Pressure words",
  ]);
});

test("traces the reply address and link targets", async () => {
  stubApi({
    ...EMAIL,
    findings: [
      {
        name: "reply_to_mismatch",
        severity: "medium",
        detail: "replies go to evil.ru instead",
      },
    ],
    links: [
      { text: "", url: "https://shop.com/a" },
      { text: "", url: "https://shop.com/b" },
      { text: "", url: "not a url" },
    ],
  });

  const { traces } = await analyzeEmail("x");

  expect(traces).toEqual([
    { target: "evil.ru", bad: true },
    { target: "shop.com", bad: false },
  ]);
});

test("says why a short email scores lower than its wording", async () => {
  stubApi({ ...EMAIL, score: 20, probability: 0.38 });

  expect((await analyzeEmail("x")).noMarksNote).toContain("too short");
});

test("a link goes to its own endpoint", async () => {
  const fetch = stubApi({ score: 0, level: "low", findings: [] });

  const result = await analyzeLink("shop.com/a");

  expect(fetch.mock.calls[0][0]).toMatch(/\/analyze\/url$/);
  expect(result.traces).toEqual([{ target: "shop.com", bad: false }]);
});

test("the report joins summary, reasons and advice", async () => {
  stubApi({
    ...EMAIL,
    explanation: { summary: "Fake.", reasons: ["bad link"], advice: "Delete it." },
  });

  expect(await fetchReport("x")).toBe("Fake.\n\n• bad link\n\nDelete it.");
});

test("errors explain what happened", async () => {
  stubApi({ detail: "email is empty" });
  await expect(analyzeEmail("x")).rejects.toThrow("Not analyzed: email is empty");

  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError()));
  await expect(analyzeEmail("x")).rejects.toThrow("does not answer");
});

test("each email has its own stable fingerprint", () => {
  expect(hash("one")).toBe(hash("one"));
  expect(hash("one")).not.toBe(hash("two"));
});
