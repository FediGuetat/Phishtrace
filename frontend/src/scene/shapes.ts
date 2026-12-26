import { hash } from "../analysis";
import { TRICKS } from "../tour";

export type Point = [number, number, number];
type Line = [x1: number, y1: number, x2: number, y2: number];

export interface Shape {
  positions: Float32Array;
  sizes: Float32Array;
}

export interface Print extends Shape {
  // which finding a dot belongs to, -1 for none
  marks: Float32Array;
  markCenters: Point[];
  core: Point;
}

export const BODY = 0;
export const FLAP = 1;
export const LETTER = 2;

const WIDTH = 3.6;
const HEIGHT = 2.3;
export const HINGE_Y = HEIGHT / 2;
export const HINGE_Z = 0.08;
export const LIFT = 1.75;
export const FLAP_OPEN = -Math.PI * 0.92;

// Math.random cannot be seeded and the same email must always get the same print
export function makeRandom(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// every dot has a job for the whole story: envelope body, flap or letter
export function makeDots(count: number) {
  const random = makeRandom(7);
  const parts = new Float32Array(count);
  const randoms = new Float32Array(count);
  const delays = new Float32Array(count);
  const curls = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const q = random();
    parts[i] = q < 0.58 ? LETTER : q < 0.7 ? FLAP : BODY;
    randoms[i] = random();
    delays[i] = random();
    const angle = random() * Math.PI * 2;
    const z = random() * 2 - 1;
    const r = Math.sqrt(1 - z * z);
    curls.set([Math.cos(angle) * r, Math.sin(angle) * r, z], i * 3);
    const tone = random();
    colors.set([0.7 + 0.3 * tone, 0.64 + 0.3 * tone, 1], i * 3);
  }
  const stars = makeStars(count, random);
  const envelope = makeEnvelope(parts, random);
  const open = openEnvelope(envelope, parts);
  const idle = makePrint(hash("phishtrace"), TRICKS, stars, parts);
  return { parts, randoms, delays, curls, colors, stars, envelope, open, idle };
}

function makeStars(count: number, random: () => number): Shape {
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const x = (random() * 2 - 1) * 16;
    const y = (random() * 2 - 1) * 10;
    positions.set([x, y, -14 + random() * 14], i * 3);
    sizes[i] = 0.9 + random() * 1.6;
  }
  return { positions, sizes };
}

function pointOnLines(lines: Line[], random: () => number): [number, number] {
  const lengths = lines.map(([x1, y1, x2, y2]) => Math.hypot(x2 - x1, y2 - y1));
  let left = random() * lengths.reduce((a, b) => a + b);
  let k = 0;
  while (left > lengths[k]) left -= lengths[k++];
  const [x1, y1, x2, y2] = lines[k];
  const f = left / lengths[k];
  const blur = () => (random() - 0.5) * 0.025;
  return [x1 + (x2 - x1) * f + blur(), y1 + (y2 - y1) * f + blur()];
}

function outline(x: number, y: number, width: number, height: number): Line[] {
  return [
    [x, y, x + width, y],
    [x + width, y, x + width, y + height],
    [x + width, y + height, x, y + height],
    [x, y + height, x, y],
  ];
}

// closed envelope with a back panel, a front panel and the letter between them
function makeEnvelope(parts: Float32Array, random: () => number): Shape {
  const positions = new Float32Array(parts.length * 3);
  const sizes = new Float32Array(parts.length);
  const [left, right] = [-WIDTH / 2, WIDTH / 2];
  const [bottom, top] = [-HEIGHT / 2, HEIGHT / 2];
  const tip = -0.25;
  const edges = outline(left, bottom, WIDTH, HEIGHT);
  const front: Line[] = [
    ...edges,
    [left, bottom, -0.5, -0.05],
    [right, bottom, 0.5, -0.05],
  ];
  const flap: Line[] = [
    [left, top, 0, tip],
    [0, tip, right, top],
  ];
  const paperWidth = 3.1;
  const paper = outline(-paperWidth / 2, -1, paperWidth, 2);
  const rows = Array.from({ length: 9 }, (_, k) =>
    k === 0 ? 0.35 : k === 8 ? 0.25 : 0.55 + random() * 0.45,
  );
  const anywhere = (): [number, number] => [
    left + random() * WIDTH,
    bottom + random() * HEIGHT,
  ];

  for (let i = 0; i < parts.length; i++) {
    let x: number;
    let y: number;
    let z = 0;
    if (parts[i] === BODY) {
      const q = random();
      if (q < 0.55) {
        [x, y] = random() < 0.6 ? pointOnLines(front, random) : anywhere();
        z = HINGE_Z;
      } else if (q < 0.88) {
        [x, y] = random() < 0.7 ? pointOnLines(edges, random) : anywhere();
        z = -HINGE_Z;
      } else {
        x = random() < 0.5 ? left : right;
        y = bottom + random() * HEIGHT;
        z = (random() * 2 - 1) * HINGE_Z;
      }
      sizes[i] = 1 + random() * 0.7;
    } else if (parts[i] === FLAP) {
      if (random() < 0.6) [x, y] = pointOnLines(flap, random);
      else {
        // folding a square in half gives an even spread over a triangle
        let [a, b] = [random(), random()];
        if (a + b > 1) [a, b] = [1 - a, 1 - b];
        x = left + a * WIDTH + (b * WIDTH) / 2;
        y = top + b * (tip - top);
      }
      z = HINGE_Z + 0.01;
      sizes[i] = 1 + random() * 0.7;
    } else {
      if (random() < 0.25) [x, y] = pointOnLines(paper, random);
      else {
        const row = Math.floor(random() * rows.length);
        x = -paperWidth / 2 + 0.2 + random() * rows[row] * (paperWidth - 0.4);
        y = 0.7 - row * 0.18 + (random() - 0.5) * 0.03;
      }
      sizes[i] = 0.7 + random() * 0.4;
    }
    positions.set([x, y, z], i * 3);
  }
  return { positions, sizes };
}

function openEnvelope(envelope: Shape, parts: Float32Array): Shape {
  const positions = envelope.positions.slice();
  const [cos, sin] = [Math.cos(FLAP_OPEN), Math.sin(FLAP_OPEN)];
  for (let i = 0; i < parts.length; i++) {
    const j = i * 3;
    if (parts[i] === FLAP) {
      const y = positions[j + 1] - HINGE_Y;
      const z = positions[j + 2] - HINGE_Z;
      positions[j + 1] = HINGE_Y + y * cos - z * sin;
      positions[j + 2] = HINGE_Z + y * sin + z * cos;
    }
    if (parts[i] === LETTER) positions[j + 1] += LIFT;
  }
  return { positions, sizes: envelope.sizes };
}

export function makeFingerprint(seed: number, dots: number, markCount: number): Print {
  const random = makeRandom(seed);
  const positions = new Float32Array(dots * 3);
  const sizes = new Float32Array(dots);
  const marks = new Float32Array(dots).fill(-1);
  const phase1 = random() * 6.28;
  const phase2 = random() * 6.28;
  const coreX = (random() - 0.5) * 0.25;
  const coreY = 0.12 + (random() - 0.5) * 0.2;
  const ridges = Math.PI * 2 * (8.5 + random() * 2);
  const loop = 0.35 + random() * 0.4;
  const regions = Array.from({ length: markCount }, (_, k) => ({
    angle:
      -Math.PI / 2 + (k + 0.5) * ((Math.PI * 2) / markCount) + (random() - 0.5) * 0.4,
    radius: 0.28 + ((k * 0.29 + random() * 0.2) % 0.5),
    sum: [0, 0, 0],
    dots: 0,
  }));

  // throw dots at random and keep the ones that land on a ridge
  let n = 0;
  for (let tries = 0; n < dots && tries < dots * 80; tries++) {
    const x = (random() * 2 - 1) * 1.3;
    const y = (random() * 2 - 1) * 1.7;
    const ex = x / 1.22;
    const ey = y / 1.62;
    const fromCenter = ex * ex + ey * ey;
    const edge = 1 - 0.05 * Math.sin(Math.atan2(ey, ex) * 5 + phase1);
    if (fromCenter > edge * edge) continue;
    const dx = x - coreX;
    const dy = (y - coreY) * 0.85;
    const radius = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    const wave =
      radius * ridges +
      1.5 * Math.sin(angle + phase1) * Math.min(radius, 1) +
      0.45 * Math.sin(3 * angle + phase2) * radius +
      loop * Math.max(0, -dy) * Math.sin(dx * 3 + phase2) * 4;
    if (Math.cos(wave) < 0.7) continue;
    // real prints have ridges that stop and split
    const gap =
      Math.sin(angle * 23 + radius * 9 + phase1) * Math.sin(radius * 31 + phase2);
    if (gap > 0.8) continue;
    const z = 0.55 * Math.sqrt(Math.max(0, 1 - fromCenter));
    positions.set([x, y, z], n * 3);
    sizes[n] = 0.75 + random() * 0.7;
    const mark = regions.findIndex((region) => {
      const turn = angle - region.angle;
      const apart = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
      return apart < 0.45 && radius > region.radius && radius < region.radius + 0.3;
    });
    if (mark >= 0) {
      marks[n] = mark;
      const region = regions[mark];
      region.sum = [region.sum[0] + x, region.sum[1] + y, region.sum[2] + z];
      region.dots++;
    }
    n++;
  }
  for (const filled = n; n < dots; n++) {
    const j = Math.floor(random() * filled) * 3;
    positions.set(positions.slice(j, j + 3), n * 3);
    sizes[n] = 0.5;
  }
  const markCenters = regions.map(({ sum, dots }): Point =>
    dots ? [sum[0] / dots, sum[1] / dots, sum[2] / dots] : [0, 0, 0.5],
  );
  return { positions, sizes, marks, markCenters, core: [coreX, coreY, 0.6] };
}

// letter dots become the print and every other dot goes back to the stars
export function makePrint(
  seed: number,
  markCount: number,
  stars: Shape,
  parts: Float32Array,
): Print {
  const letters = [...parts.keys()].filter((i) => parts[i] === LETTER);
  const print = makeFingerprint(seed, letters.length, markCount);
  const positions = stars.positions.slice();
  const sizes = stars.sizes.slice();
  const marks = new Float32Array(parts.length).fill(-1);
  letters.forEach((i, n) => {
    positions.set(print.positions.subarray(n * 3, n * 3 + 3), i * 3);
    sizes[i] = print.sizes[n];
    marks[i] = print.marks[n];
  });
  return { ...print, positions, sizes, marks };
}
