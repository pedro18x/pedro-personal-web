import { FORM } from "./tunables";

const length = Math.hypot(...FORM.from);
/** The key light's direction, unit length, world. */
export const LIGHT: readonly [number, number, number] = [
  FORM.from[0] / length,
  FORM.from[1] / length,
  FORM.from[2] / length,
];
