import { colorNumberToRgb } from '../read/colors.ts';

/** The grays as the approved CAD standard shows them, on its page and in its PDF. */
const GRAYS: Record<number, number> = { 251: 102, 252: 102, 253: 153, 254: 204 };

/** An AutoCAD color number as a CSS color. Calculated, and not checked in AutoCAD. */
export const cssColor = (number: number) => {
  const gray = GRAYS[number];
  return `rgb(${(gray ? [gray, gray, gray] : colorNumberToRgb(number)).join(' ')})`;
};
