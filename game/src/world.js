// Stormglass world: a flooded art-deco city under a dusk storm.
// Pure data + geometry helpers. No DOM, no canvas — the flight model and
// the renderer both read this, and the tests import it directly.

// Deterministic hash noise so every pilot flies the same city and the
// screenshots are reproducible. Returns 0..1.
export function hash2(a, b) {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const CITY = {
  // Blocks on a 150 m grid; streets between them are flooded canals.
  block: 150,
  street: 46,
  cols: 9, // x from -4..4 blocks
  rows: 26, // y from -2..23 blocks, course runs north (+y)
  waterZ: 0,
};

// The eight storm gates: a weaving climb north through the towers.
// Each gate is a ring standing in a vertical plane facing the course.
export const GATES = [
  { x: 0, y: 420, z: 96, r: 30 },
  { x: -170, y: 820, z: 122, r: 30 },
  { x: 150, y: 1240, z: 104, r: 29 },
  { x: -60, y: 1660, z: 148, r: 29 },
  { x: 210, y: 2080, z: 126, r: 28 },
  { x: -200, y: 2500, z: 158, r: 28 },
  { x: 60, y: 2920, z: 134, r: 27 },
  { x: 0, y: 3320, z: 112, r: 27 },
];

// Rooftop runway at the north end, aligned with the course (heading 000).
export const RUNWAY = {
  x: 0,
  y0: 3620,
  y1: 3980,
  halfWidth: 34,
  roofZ: 82,
};

export const START = { x: 0, y: -260, z: 118, heading: 0, speed: 52 };

// Build the tower list once. Towers near the gate line are kept lower so
// the course is flyable; the skyline behind them can be tall and moody.
export function buildCity() {
  const towers = [];
  for (let col = -4; col <= 4; col++) {
    for (let row = -2; row < 24; row++) {
      const cx = col * CITY.block;
      const cy = row * CITY.block + 75;
      // Keep the runway roof and its approach clear of random towers.
      if (Math.abs(cx) < 120 && cy > 3450) continue;
      const n = hash2(col + 40, row + 40);
      const nearCourse = Math.abs(cx) <= 300;
      const h = nearCourse ? 44 + n * 52 : 70 + n * 105;
      const w = 62 + hash2(col + 90, row) * 34;
      const d = 62 + hash2(col, row + 90) * 34;
      towers.push({
        x: cx, y: cy, w, d, h,
        seed: (col + 40) * 131 + (row + 40),
        crown: hash2(col + 7, row + 13) > 0.55, // stepped deco crown
        beacon: hash2(col + 21, row + 3) > 0.72,
      });
    }
  }
  // The runway host tower: one broad slab under the strip.
  towers.push({
    x: RUNWAY.x, y: (RUNWAY.y0 + RUNWAY.y1) / 2 - 30,
    w: 150, d: 470, h: RUNWAY.roofZ, seed: 999, crown: false,
    beacon: false, runwayHost: true,
  });
  return towers;
}

// Is a point inside a tower footprint (with a small margin)?
export function towerAt(towers, x, y, margin = 0) {
  for (const t of towers) {
    if (Math.abs(x - t.x) <= t.w / 2 + margin &&
        Math.abs(y - t.y) <= t.d / 2 + margin) return t;
  }
  return null;
}

// Distance from the plane to a gate centre, and whether the plane crossed
// the gate plane inside the ring between two positions. Crossing-based so
// a fast pass through the ring always counts, never tunnels past.
export function gateCrossed(gate, prev, next) {
  if ((prev.y - gate.y) * (next.y - gate.y) > 0) return false;
  if (prev.y === next.y) return false;
  const t = (gate.y - prev.y) / (next.y - prev.y);
  const cx = prev.x + (next.x - prev.x) * t;
  const cz = prev.z + (next.z - prev.z) * t;
  const dx = cx - gate.x;
  const dz = cz - gate.z;
  return dx * dx + dz * dz <= gate.r * gate.r;
}

export function overRunway(x, y) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.halfWidth &&
    y >= RUNWAY.y0 && y <= RUNWAY.y1;
}
