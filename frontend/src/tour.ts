// the start page is one flight, step 0 is the paste box and 1 to 8 are the tricks
export const TRICKS = 8;
export const SPLIT_STEP = TRICKS + 1;
export const QUIZ_STEP = TRICKS + 2;

// cards and print swap sides at every step, -1 is left
export const cardSide = (step: number) => (step % 2 ? 1 : -1);

// rests at every step for a while so there is time to read
export function restAtSteps(position: number): number {
  const step = Math.floor(position);
  const f = Math.min(1, Math.max(0, (position - step - 0.25) / 0.5));
  return step + f * f * (3 - 2 * f);
}

// cards come from far away and leave past the viewer, distance is in steps
export function placeCard(card: HTMLElement, step: number, distance: number): void {
  const away = Math.abs(distance);
  const side = cardSide(step);
  const depth = distance < 0 ? 1600 : 800;
  const drift = distance < 0 ? -25 : 30;
  card.style.visibility = away < 0.7 ? "visible" : "hidden";
  card.style.opacity = String(Math.max(0, 1 - (away / 0.65) ** 2));
  card.inert = away > 0.4;
  card.style.transform =
    `translate3d(${side * distance * drift}vw, ${distance * -12}vh, ` +
    `${distance * depth}px) rotateY(${side * distance * 55}deg)`;
}
