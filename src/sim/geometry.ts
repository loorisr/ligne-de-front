/** Cases d'une ligne en 4-connexité : aucune fuite en diagonale. */
export function lineTiles(x0: number, y0: number, x1: number, y1: number, max = 60): [number, number][] {
  const out: [number, number][] = [[x0, y0]];
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x1 > x0 ? 1 : -1;
  const sy = y1 > y0 ? 1 : -1;
  let x = x0;
  let y = y0;
  let ix = 0;
  let iy = 0;
  while ((ix < dx || iy < dy) && out.length < max) {
    if (iy >= dy || (ix < dx && (1 + 2 * ix) * dy < (1 + 2 * iy) * dx)) {
      x += sx;
      ix++;
    } else {
      y += sy;
      iy++;
    }
    out.push([x, y]);
  }
  return out;
}
