// the start page is one flight, step 0 is the paste box and 1 to 8 are the tricks
export const TRICKS = 8;
export const SPLIT_STEP = TRICKS + 1;
export const QUIZ_STEP = TRICKS + 2;

// cards and print swap sides at every step, -1 is left
export const cardSide = (step: number) => (step % 2 ? 1 : -1);

export interface Flight {
  position: number;
  speed: number;
}

// starts and stops softly like a spring that never swings past its goal
export function glide(flight: Flight, goal: number, seconds: number): void {
  const stiffness = 6;
  const pull = stiffness ** 2 * (goal - flight.position) - 2 * stiffness * flight.speed;
  // the limit keeps a jump over many cards from flashing by
  flight.speed = Math.min(4, Math.max(-4, flight.speed + pull * seconds));
  flight.position += flight.speed * seconds;
  if (Math.abs(goal - flight.position) + Math.abs(flight.speed) < 0.002) {
    flight.position = goal;
    flight.speed = 0;
  }
}

// turns wheel events into single steps, a touchpad keeps sending them after a swipe
export function makeWheelReader(): (delta: number, now: number) => number {
  let lastStep = -Infinity;
  let lastEvent = -Infinity;
  let quietest = 0;
  return (delta, now) => {
    const size = Math.abs(delta);
    if (size < 4) return 0;
    const paused = now - lastEvent > 200;
    lastEvent = now;
    if (now - lastStep < 700) {
      quietest = size;
      return 0;
    }
    // the rest of a swipe only gets weaker so a stronger event is a new swipe
    const pushed = size > quietest + 40;
    quietest = Math.min(quietest, size);
    if (!paused && !pushed) return 0;
    lastStep = now;
    quietest = size;
    return Math.sign(delta);
  };
}

// a long card or the text box scrolls first before the page moves on
export function canScroll(target: EventTarget | null, direction: number): boolean {
  let element = target instanceof Element ? target : null;
  for (; element; element = element.parentElement) {
    const { scrollTop, scrollHeight, clientHeight } = element;
    const room = direction > 0 ? scrollHeight - clientHeight - scrollTop : scrollTop;
    if (room > 1 && /auto|scroll/.test(getComputedStyle(element).overflowY))
      return true;
  }
  return false;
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
