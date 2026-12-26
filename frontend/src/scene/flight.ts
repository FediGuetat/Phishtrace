import { cardSide, QUIZ_STEP, SPLIT_STEP, TRICKS } from "../tour";
import type { Point } from "./shapes";

// how the view differs from the paste box, the anchor is what the camera looks at
export interface Pose {
  distance: number;
  x: number;
  y: number;
  turnY: number;
  turnX: number;
  roll: number;
  anchorX: number;
  anchorY: number;
  anchorZ: number;
  stars: number;
}

export const HOME: Pose = {
  distance: 0,
  x: 0,
  y: 0,
  turnY: 0,
  turnX: 0,
  roll: 0,
  anchorX: 0,
  anchorY: 0,
  anchorZ: 0,
  stars: 0,
};

export function makePoses(marks: Point[], small: boolean): Pose[] {
  const poses = Array.from({ length: QUIZ_STEP + 1 }, (_, step): Pose => {
    if (step === 0) return HOME;
    const side = cardSide(step);
    const stars = step * 1.8;
    if (step > TRICKS) {
      // the paste box view has the print at 1.75 on a computer
      const x = small ? 0 : -side * 1.7 - 1.75;
      const distance = step === SPLIT_STEP ? 0 : -0.3;
      return { ...HOME, x, distance, stars, turnY: side * 0.15 };
    }
    // close enough to see single ridges
    const [anchorX, anchorY, anchorZ] = marks[step - 1];
    return {
      ...HOME,
      distance: small ? -3.6 : -3.1,
      x: small ? 0 : -side * 1.15 - 1.75,
      y: small ? -0.6 : 0,
      turnY: side * 0.45 - anchorX * 0.35,
      turnX: anchorY * 0.3,
      anchorX,
      anchorY,
      anchorZ,
      stars,
    };
  });
  return poses;
}

export function poseAt(position: number, poses: Pose[]): Pose {
  const step = Math.min(poses.length - 2, Math.floor(position));
  const f = position - step;
  const pose = mix(poses[step], poses[step + 1], f);
  // fly back, swing around and dive in again
  const swing = Math.sin(f * Math.PI);
  const direction = step % 2 ? 1 : -1;
  pose.distance += swing * 1.5;
  pose.turnY += swing * 0.75 * direction;
  pose.roll += swing * 0.22 * direction;
  return pose;
}

export function mix(a: Pose, b: Pose, f: number): Pose {
  const pose = { ...a };
  for (const key of Object.keys(a) as (keyof Pose)[]) {
    pose[key] += (b[key] - a[key]) * f;
  }
  return pose;
}
