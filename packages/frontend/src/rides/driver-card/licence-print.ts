/** How wide the card's heavy type prints, in ems: capitals and round letters are wider than l or i. */
function printedWidth(text: string): number {
  return [...text].reduce((width, letter) => {
    if (/[\sijl.,'|!:;I-]/.test(letter)) return width + 0.29;
    if (/[frt]/.test(letter)) return width + 0.42;
    if (/[mwMW@%]/.test(letter)) return width + 0.92;
    if (/\p{Lu}/u.test(letter)) return width + 0.72;
    return width + 0.61;
  }, 0);
}

/** The type size, in card units, that prints this text on one line of the given width. */
export function oneLineSize(text: string, width: number, largest: number): number {
  return Math.min(largest, width / Math.max(printedWidth(text), 1));
}

/** A name prints on one line while that stays readable, else on two smaller ones. */
export function nameSize(name: string): number {
  const column = 168;
  const oneLine = oneLineSize(name, column, 32);
  if (oneLine >= 19) return oneLine;
  const words = name.split(/\s+/).map((word) => oneLineSize(word, column, 21));
  return Math.max(12, Math.min(oneLine * 1.7, ...words));
}
