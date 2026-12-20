// The alpine valley: an analytic heightfield (no assets) with a flat valley floor,
// forested shoulders, snow peaks east and west, a lake, and level pads flattened
// under the home strip and each village so landings and drops read fairly.

import { WORLD } from './config.js';
import { clamp, hash2, lerp, smoothstep } from './random.js';

// Places the heightfield is flattened for: home strip + villages (x, z, radius, height).
export const FLAT_PADS = [
  { x: 0, z: 1150, r: 340, h: 26 },      // home strip, south end of the valley
  { x: -260, z: 420, r: 230, h: 34 },   // Aldermere
  { x: 330, z: -180, r: 230, h: 40 },   // Steinbrunn
  { x: -420, z: -760, r: 240, h: 52 },  // Hochwald
  { x: 180, z: -1330, r: 230, h: 46 },  // Tarnwick
  { x: 620, z: 760, r: 200, h: 30 },    // Lumenfeld
];

export const LAKE = { x: 760, z: -520, rx: 430, rz: 300, level: 22 };

function ridgeNoise(x, z) {
  // Layered sine ridges: cheap, smooth, and identical everywhere it is sampled.
  return (
    Math.sin(x * 0.0016 + z * 0.0009) * 0.42 +
    Math.sin(x * 0.0042 - z * 0.0027 + 1.7) * 0.28 +
    Math.sin((x + z) * 0.0091 + 4.2) * 0.18 +
    Math.sin(x * 0.021 - z * 0.013 + 2.3) * 0.12
  );
}

export function terrainHeight(x, z) {
  const ax = Math.abs(x);
  // Valley floor rolls gently; shoulders climb into peaks toward both walls and
  // toward the far (north) end, so the route north always feels like going up-country.
  let h = 30 + ridgeNoise(x, z) * 16;
  const wall = smoothstep(520, 2050, ax);
  h += wall * wall * 560;
  h += smoothstep(-1500, -2300, z) * 260;
  h += smoothstep(1750, 2300, z) * 180;
  h += Math.max(0, ridgeNoise(x * 1.7 + 900, z * 1.7)) * wall * 300;
  // Lake basin dips below its water level.
  const lakeD = ((x - LAKE.x) / LAKE.rx) ** 2 + ((z - LAKE.z) / LAKE.rz) ** 2;
  if (lakeD < 1.6) h = lerp(LAKE.level - 14, h, smoothstep(0.75, 1.6, lakeD));
  // Flatten pads last so villages and the strip sit level.
  for (const pad of FLAT_PADS) {
    const d = Math.hypot(x - pad.x, z - pad.z);
    if (d < pad.r * 1.7) h = lerp(pad.h, h, smoothstep(pad.r * 0.55, pad.r * 1.7, d));
  }
  return h;
}

export function isWater(x, z) {
  const d = ((x - LAKE.x) / LAKE.rx) ** 2 + ((z - LAKE.z) / LAKE.rz) ** 2;
  return d < 0.92;
}

// Colour of one terrain cell from its height and slope. The valley floor is a
// patchwork of farm fields — tint by 4-cell blocks so fields read as fields,
// not as a checkerboard — while the shoulders go forest, rock, then snow.
export function terrainColour(x, z, h, slope) {
  const tint = hash2(Math.round(x / WORLD.cell), Math.round(z / WORLD.cell));
  const field = hash2(Math.floor(x / (WORLD.cell * 4)), Math.floor(z / (WORLD.cell * 4)));
  if (isWater(x, z)) return field > 0.8 ? '#4a9cc4' : '#2f7fa8';
  if (h > 430 + tint * 60) return '#f4f8fb';                       // snowline
  if (slope > 0.85 || h > 330) return tint > 0.5 ? '#7a7268' : '#5d564d'; // bare rock
  if (h > 150) return tint > 0.45 ? '#2f6b3c' : '#24522f';        // pine forest
  if (h > 84) return field > 0.5 ? '#4c8a4a' : '#3d7a40';          // high pasture
  if (field > 0.82) return '#c9b458';                              // ripe grain
  if (field > 0.62) return '#8fb45a';                              // young crop
  if (field > 0.34) return '#69a854';                              // meadow
  return '#57984e';                                                // deep pasture
}

// Pine trees scattered by hash on forested ground; render.js culls by distance.
export function treeAt(gx, gz) {
  const cell = 46;
  const x = gx * cell + hash2(gx, gz) * cell;
  const z = gz * cell + hash2(gz, gx * 3 + 7) * cell;
  const h = terrainHeight(x, z);
  if (h < 46 || h > 340 || isWater(x, z)) return null;
  // Sparse copses on the valley floor, dense forest on the shoulders.
  const density = h < 84 ? 0.16 : 0.62;
  if (hash2(gx * 5 + 1, gz * 5 + 2) > density) return null;
  for (const pad of FLAT_PADS) {
    if (Math.hypot(x - pad.x, z - pad.z) < pad.r * 0.8) return null;
  }
  return { x, z, h, size: 9 + hash2(gx + 31, gz + 17) * 8 };
}

export function clampToWorld(value) {
  return clamp(value, -WORLD.half, WORLD.half);
}
