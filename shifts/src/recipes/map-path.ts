// Alternate rows of four and three objects. Both the rail and the buttons
// share the centre of each number as their anchor in this SVG coordinate space.
export const mapWidth = 400;
const rowGap = 112;
const bend = 32;
export function station(i: number) {
  const offset = i % 7;
  const row = 2 * Math.floor(i / 7) + Number(offset >= 4);
  const x = offset < 4 ? 62 + offset * 92 : 292 - (offset - 4) * 92;
  return {x, y:98 + row * rowGap};
}

export const mapHeight = (count: number) => station(Math.max(0, count - 1)).y + 28;

export function rail(i: number) {
  const a = station(i), b = station(i + 1);
  const start = `M${a.x} ${a.y}`;
  if (a.y === b.y) return start + `H${b.x}`;
  const right = a.x > mapWidth / 2;
  const turn = right ? mapWidth - 16 : 16;
  const radius = right ? bend : -bend;
  const sweep = right ? 1 : 0;
  return start + `H${turn - radius} a${bend} ${bend} 0 0 ${sweep} ${radius} ${bend}` +
    ` V${b.y - bend} a${bend} ${bend} 0 0 ${sweep} ${-radius} ${bend} H${b.x}`;
}
