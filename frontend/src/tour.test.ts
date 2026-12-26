import { expect, test } from "vitest";
import { glide, makeWheelReader, placeCard } from "./tour";

test("the flight reaches the next card and never swings past it", () => {
  const flight = { position: 3, speed: 0 };
  const positions = Array.from({ length: 120 }, () => {
    glide(flight, 4, 1 / 60);
    return flight.position;
  });

  expect(Math.max(...positions)).toBe(4);
  expect(positions.at(-1)).toBe(4);
  expect(positions[59]).toBeGreaterThan(0.95 + 3);
});

test("one wheel click is one step and quick clicks do not skip cards", () => {
  const read = makeWheelReader();

  expect([0, 50, 100, 150].map((now) => read(100, now))).toEqual([1, 0, 0, 0]);
  expect(read(-100, 1000)).toBe(-1);
});

test("a long touchpad swipe is one step and a second swipe is another", () => {
  const read = makeWheelReader();
  const swipe = (start: number) =>
    Array.from({ length: 80 }, (_, i) => read(120 * 0.95 ** i, start + i * 16));
  const steps = (events: number[]) => events.reduce((sum, step) => sum + step, 0);

  expect(steps(swipe(0))).toBe(1);
  // starts while the first one still fades out
  expect(steps(swipe(900))).toBe(1);
});

test("only the card in front can be used", () => {
  const card = document.createElement("div");

  placeCard(card, 2, 0);
  expect([card.inert, card.style.visibility, card.style.opacity]).toEqual([
    false,
    "visible",
    "1",
  ]);
  placeCard(card, 2, -1);
  expect([card.inert, card.style.visibility]).toEqual([true, "hidden"]);
});
