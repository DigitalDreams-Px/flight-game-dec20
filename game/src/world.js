// The route: five villages, the home strip, the mail rings strung between them,
// parcel-drop targets on village greens, thermals over sunlit slopes, and clouds.

import { terrainHeight } from './terrain.js';
import { seededRandom } from './random.js';

export const HOME_STRIP = {
  x: 0, z: 1150, heading: 0, length: 460, width: 34, // heading 0 = north, down the valley
};

export const VILLAGES = [
  { name: 'Aldermere', x: -260, z: 420, houses: 16, roof: '#a8433a', seed: 11 },
  { name: 'Steinbrunn', x: 330, z: -180, houses: 18, roof: '#7a4a2b', seed: 23 },
  { name: 'Hochwald', x: -420, z: -760, houses: 15, roof: '#5d6e46', seed: 37 },
  { name: 'Tarnwick', x: 180, z: -1330, houses: 17, roof: '#8a5a7d', seed: 41 },
  { name: 'Lumenfeld', x: 620, z: 760, houses: 13, roof: '#b07a2e', seed: 53 },
];

// Each village's houses are laid out once, deterministically, around its green.
for (const village of VILLAGES) {
  const rand = seededRandom(village.seed * 7919);
  village.buildings = [];
  for (let i = 0; i < village.houses; i++) {
    const angle = (i / village.houses) * Math.PI * 2 + rand() * 0.5;
    const radius = 42 + rand() * 95;
    const x = village.x + Math.cos(angle) * radius;
    const z = village.z + Math.sin(angle) * radius * 0.8;
    village.buildings.push({
      x, z,
      w: 13 + rand() * 12,
      d: 11 + rand() * 9,
      h: 8 + rand() * 7,
      rot: Math.round(rand() * 3) * (Math.PI / 2) + (rand() - 0.5) * 0.3,
      wall: ['#f2e6cf', '#e8d5b5', '#f6efe0', '#e2c9a8'][Math.floor(rand() * 4)],
    });
  }
  village.church = { x: village.x + 18, z: village.z - 26, h: 34 };
  village.green = { x: village.x, z: village.z, r: 34 }; // parcel target
}

// Mail rings: fly through the hoop. `facing` is the heading you cross it on.
export const RINGS = [
  { id: 'aldermere', label: 'Aldermere ring', x: -260, z: 700, y: 150, r: 34, facing: 0 },
  { id: 'pass', label: 'High Pass ring', x: -80, z: -470, y: 300, r: 36, facing: 0 },
  { id: 'lake', label: 'Tarn ring', x: 760, z: -520, y: 165, r: 38, facing: Math.PI },
  { id: 'lumenfeld', label: 'Lumenfeld ring', x: 620, z: 1020, y: 145, r: 34, facing: Math.PI },
];

// Thermals: columns of rising air over sun-warmed slopes. Free altitude, if you find them.
export const THERMALS = [
  { x: -700, z: 60, r: 150, lift: 7 },
  { x: 820, z: -980, r: 170, lift: 8 },
  { x: -240, z: -1120, r: 140, lift: 6 },
];

export const CLOUDS = (() => {
  const rand = seededRandom(20261221);
  const clouds = [];
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: (rand() - 0.5) * 4600,
      z: (rand() - 0.5) * 4600,
      y: 520 + rand() * 260,
      r: 90 + rand() * 190,
      puffs: 4 + Math.floor(rand() * 4),
      seed: Math.floor(rand() * 10000),
    });
  }
  return clouds;
})();

export function groundAt(x, z) {
  return terrainHeight(x, z);
}

export function villageByName(name) {
  return VILLAGES.find((v) => v.name === name);
}
