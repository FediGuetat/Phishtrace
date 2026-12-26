export const API = import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8000";

const PAUSE = 3_000;
const GIVE_UP = 180_000;

let ready: Promise<void> | null = null;

// a free server sleeps when nobody visits and the first request wakes it up
export function waitForServer(): Promise<void> {
  ready ??= knock().catch((error) => {
    ready = null;
    throw error;
  });
  return ready;
}

async function knock(): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < GIVE_UP) {
    try {
      const response = await fetch(API + "/health");
      if (response.ok) return;
    } catch {
      // still asleep
    }
    await new Promise((done) => setTimeout(done, PAUSE));
  }
  throw Error("The analyzer does not answer. Try again in a few minutes.");
}
