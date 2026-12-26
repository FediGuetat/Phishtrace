import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { App } from "./App";
import { EMAIL, stubApi } from "./test-api";

// no webgl here, like in a very old browser, so the result shows without animation
vi.mock("./scene/Scene", () => ({
  Scene: class {
    constructor() {
      throw Error("no webgl");
    }
  },
}));

const waitForServer = vi.hoisted(() => vi.fn());
vi.mock("./server", () => ({ API: "", waitForServer }));

const REPORT = { summary: "Looks fine.", reasons: [], advice: "Nothing to do." };

beforeEach(() => {
  history.replaceState(null, "", "/");
  waitForServer.mockResolvedValue(undefined);
});

function submit(text: string) {
  render(<App />);
  fireEvent.change(screen.getByLabelText("Email source or link"), {
    target: { value: text },
  });
  fireEvent.click(screen.getByText("Analyze"));
}

test("writes the ai report only after a click", async () => {
  let answer = (_response: Response) => {};
  const slowReport = new Promise<Response>((resolve) => (answer = resolve));
  const fetch = stubApi(EMAIL);
  fetch.mockResolvedValueOnce(Response.json(EMAIL)).mockReturnValueOnce(slowReport);
  submit("Subject: hi\n\nhello");

  await screen.findByText("Looks clean");
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText("Write AI report"));
  expect(screen.getByText("Writing the report…")).toBeTruthy();
  answer(Response.json({ ...EMAIL, explanation: REPORT }));
  await waitFor(() => expect(screen.getAllByText(/Looks fine/).length).toBe(2));
});

test("a failed report can be asked for again", async () => {
  stubApi(EMAIL, EMAIL, { ...EMAIL, explanation: REPORT });
  submit("Subject: hi\n\nhello");

  fireEvent.click(await screen.findByText("Write AI report"));
  fireEvent.click(await screen.findByText("Ask again"));

  await waitFor(() => expect(screen.getAllByText(/Looks fine/).length).toBe(2));
});

test("html inside an email is shown as text and never runs", async () => {
  const attack = "<img src=x onerror=alert(1)>";
  stubApi({
    ...EMAIL,
    sender: attack,
    subject: attack,
    findings: [{ name: "urgency_language", severity: "medium", detail: attack }],
    links: [{ text: attack, url: "javascript:alert(1)" }],
    attachments: [attack],
    explanation: { summary: attack, reasons: [attack], advice: attack },
  });
  submit(`Subject: ${attack}\n\n${attack}`);

  fireEvent.click(await screen.findByText("Write AI report"));
  await waitFor(() => expect(document.body.textContent).toContain(attack));
  expect(document.querySelector("img[src=x]")).toBeNull();
  expect(document.querySelector("a[href^=javascript]")).toBeNull();
});

test("a link never asks for an ai report", async () => {
  const fetch = stubApi({ score: 0, level: "low", findings: [] });
  submit("https://shop.com/a");

  await screen.findByText("Looks clean");
  expect(screen.queryByText("AI report", { selector: "h2" })).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
});

test.each([
  ["", "Paste an email or a link first."],
  ["bob@corp.com", "That is only an address. Paste the full email."],
])("explains why %j cannot be analyzed", (text, message) => {
  const fetch = stubApi(EMAIL);
  submit(text);

  expect(screen.getByText(message)).toBeTruthy();
  expect(fetch).not.toHaveBeenCalled();
});

test("shows the message of the api when it refuses an email", async () => {
  stubApi({ detail: "this email could not be read" });
  submit("Subject: hi\n\nhello");

  await screen.findByText("Not analyzed: this email could not be read");
});

test("outlook files are refused", async () => {
  const fetch = stubApi(EMAIL);
  render(<App />);
  const file = new File([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1])], "mail.msg");
  fireEvent.change(screen.getByLabelText("Email file"), { target: { files: [file] } });

  await screen.findByText(/Outlook .msg files are not supported/);
  expect(fetch).not.toHaveBeenCalled();
});

test("html from the email stays plain text", async () => {
  const detail = "goes to evil.com/<img src=x>";
  stubApi({
    ...EMAIL,
    findings: [{ name: "suspicious_url", severity: "high", detail }],
    links: [{ text: "", url: "http://evil.com/<img src=x>" }],
  });
  submit("Subject: hi\n\nhello");

  fireEvent.click(
    await screen.findByText("Hidden link target", { selector: ".verdict strong" }),
  );

  expect(screen.getByText(detail)).toBeTruthy();
  expect(document.querySelector(".verdict img")).toBeNull();
  expect(document.querySelector(".src mark")?.textContent).toContain("evil.com");
});

test("the quiz on the start page explains the trick and opens the analysis", async () => {
  const fetch = stubApi(EMAIL);
  render(<App />);

  fireEvent.click(screen.getByText("Real", { selector: "button" }));
  expect(screen.getByText("It is fake.")).toBeTruthy();
  fireEvent.click(screen.getByText("See the full analysis"));

  await screen.findByText("High risk");
  expect(fetch).not.toHaveBeenCalled();
});

test("examples work while the server sleeps but own emails wait for it", async () => {
  let wake = () => {};
  waitForServer.mockReturnValue(new Promise<void>((resolve) => (wake = resolve)));
  stubApi(EMAIL);
  submit("Subject: hi\n\nhello");
  expect(screen.getByText(/The server is waking up/)).toBeTruthy();

  fireEvent.click(screen.getByText("PayPal warning"));
  await screen.findByText("High risk");
  fireEvent.click(screen.getByText("Try another email"));
  fireEvent.click(screen.getByText("Analyze"));
  wake();
  await screen.findByText("Looks clean");
});

test("one scroll on the start page moves one card", () => {
  render(<App />);
  const current = () =>
    document.querySelector(".rail [aria-current]")?.getAttribute("aria-label");

  fireEvent.wheel(document.body, { deltaY: 100 });
  expect(current()).toBe("Fake sender name");
  fireEvent.keyDown(document.body, { key: "ArrowUp" });
  expect(current()).toBe("Check an email");
});

test("the logo leads back to the paste box and drops a running analysis", async () => {
  stubApi(EMAIL);
  render(<App />);
  const step = () => document.querySelector(".rail [aria-current]");

  fireEvent.keyDown(document.body, { key: "End" });
  expect(step()?.getAttribute("aria-label")).toBe("Real or fake?");
  fireEvent.click(screen.getByText("See how it works", { exact: false }));
  fireEvent.click(screen.getByText("PayPal warning"));
  fireEvent.click(screen.getByText("Phishtrace", { selector: ".logo" }));
  await new Promise((done) => setTimeout(done, 50));

  expect(step()?.getAttribute("aria-label")).toBe("Check an email");
  expect(document.querySelector(".verdict")).toBeNull();
});
