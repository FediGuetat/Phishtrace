// the whole story is one timeline in seconds and scrolling or autoplay moves along it
export const GATHER = 3.2;
export const FLAP_START = 4.2;
export const FLAP_TIME = 2.6;
export const LIFT_START = 6.2;
export const LIFT_TIME = 2.8;
export const OPEN_END = 9.6;
export const PRINT_TIME = 4.2;
export const MARKS_START = 14.6;
export const MARK_GAP = 1.6;

export interface Timeline {
  marks: number;
  // which mark shows the second print, -1 for none
  ghostMark: number;
  traces: number;
  verdict: number;
  end: number;
}

// camera distance, print x, print y, scale, turn y, turn x
type View = [number, number, number, number, number, number];
export type Keyframe = [time: number, ...View];

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ease = (f: number) => (f < 0.5 ? 4 * f ** 3 : 1 - (2 - 2 * f) ** 3 / 2);
// 0 before the start, 1 after the end and a smooth move in between
export const span = (time: number, start: number, length: number) =>
  ease(clamp01((time - start) / length));

export function makeTimeline(
  marks: number,
  ghostMark: number,
  hasTraces: boolean,
): Timeline {
  const traces = MARKS_START + marks * MARK_GAP + 0.4;
  const verdict = traces + (hasTraces ? 2.6 : 1.4);
  return { marks, ghostMark, traces, verdict, end: verdict + 3 };
}

export function captionAt(time: number, timeline: Timeline): string {
  if (time < 0 || time >= timeline.verdict) return "";
  if (time < GATHER) return "An email arrives";
  if (time < OPEN_END) return "Opening it";
  if (time < MARKS_START) return "Lifting the trace";
  return timeline.marks ? "Under the lamp" : "Looking for marks";
}

export function makeKeyframes(timeline: Timeline | null, small: boolean): Keyframe[] {
  const frames: Keyframe[] = [
    [-4, 6.6, 1.75, 0, 1, 0, 0],
    [0, 6.6, 1.75, 0, 1, 0, 0],
    [2.6, 7.2, 0, -0.55, 1, -0.45, 0.1],
    [FLAP_START, 7, 0, -0.6, 1, -0.2, 0.05],
    [7, 6.6, 0, -0.9, 1, 0.4, 0.18],
    [OPEN_END, 6.4, 0, -0.9, 1, 0.25, 0.1],
    [OPEN_END + 2.8, 5.1, 0, 0, 1, 0, 0],
    [MARKS_START, 5.3, 0, 0, 1, 0.15, 0],
  ];
  if (timeline) {
    frames.push([timeline.traces, 5.6, 0.3, -0.2, 1, -0.1, 0]);
    frames.push([timeline.verdict + 0.5, 6.4, -1.45, 0, 1, -0.12, 0]);
  }
  if (!small) return frames;
  // phones show the print above the text instead of next to it
  return frames.map(([time, distance, , y, , turnY, turnX]) => {
    let height = 0.6;
    if (time <= 0) height = 1.5;
    else if (time < OPEN_END) height = y + 0.5;
    else if (timeline && time >= timeline.verdict) height = 1.25;
    return [time, distance + 1.2, 0, height, 0.66, turnY, turnX];
  });
}

export function viewAt(time: number, frames: Keyframe[]): Keyframe {
  const next = frames.findIndex((frame) => frame[0] > time);
  if (next === -1) return frames[frames.length - 1];
  const a = frames[Math.max(0, next - 1)];
  const b = frames[next];
  const f = b[0] > a[0] ? span(time, a[0], b[0] - a[0]) : 0;
  return a.map((value, i) => value + (b[i] - value) * f) as Keyframe;
}
