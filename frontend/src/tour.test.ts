import { expect, test } from "vitest";
import { placeCard, restAtSteps } from "./tour";

test("the flight rests at a step and moves between two", () => {
  expect(restAtSteps(3)).toBe(3);
  expect(restAtSteps(3.2)).toBe(3);
  expect(restAtSteps(3.5)).toBe(3.5);
  expect(restAtSteps(3.8)).toBe(4);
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
