import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.useRealTimers();
  vi.resetModules();
});

test("keeps knocking until the server is awake and then stops", async () => {
  vi.useFakeTimers();
  const fetch = vi
    .fn()
    .mockRejectedValueOnce(Error("asleep"))
    .mockResolvedValueOnce(new Response("", { status: 502 }))
    .mockResolvedValue(new Response("{}"));
  vi.stubGlobal("fetch", fetch);
  const { waitForServer } = await import("./server");

  const ready = Promise.all([waitForServer(), waitForServer()]);
  await vi.runAllTimersAsync();
  await ready;
  await waitForServer();

  expect(fetch).toHaveBeenCalledTimes(3);
});

test("gives up after a while but can be asked again", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn().mockRejectedValue(Error("down"));
  vi.stubGlobal("fetch", fetch);
  const { waitForServer } = await import("./server");

  const failed = expect(waitForServer()).rejects.toThrow("does not answer");
  await vi.runAllTimersAsync();
  await failed;

  fetch.mockResolvedValue(new Response("{}"));
  await waitForServer();
});
