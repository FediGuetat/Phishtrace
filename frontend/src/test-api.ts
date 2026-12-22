import { vi } from "vitest";
import type { EmailResponse } from "./api";

export const EMAIL: EmailResponse = {
  score: 12,
  level: "low",
  probability: 0.12,
  verified_sender: false,
  sender: "Sam <sam@corp.com>",
  subject: "lunch",
  findings: [],
  links: [],
  attachments: [],
  explanation: null,
};

// answers every request with the next body and repeats the last one
export function stubApi(...bodies: object[]) {
  const fetch = vi.fn(async (_url: string, _options: RequestInit) => {
    const body = bodies.length > 1 ? bodies.shift() : bodies[0];
    return Response.json(body, { status: body && "detail" in body ? 422 : 200 });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
