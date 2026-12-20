// The day's mail run: an ordered list of legs — rings to thread, parcels to drop
// on village greens, and a landing back home to close the sortie. Each leg knows
// how to test itself against the aircraft and what it is worth.

import { SCORE } from './config.js';
import { HOME_STRIP, RINGS, villageByName } from './world.js';
import { distance2D } from './random.js';

function ringLeg(ringId, briefing) {
  const ring = RINGS.find((r) => r.id === ringId);
  return {
    kind: 'ring',
    title: ring.label,
    briefing,
    target: { x: ring.x, y: ring.y, z: ring.z },
    ring,
    // Crossed when the aircraft passes the ring's plane inside the hoop.
    test(plane, prev) {
      const fx = Math.sin(ring.facing);
      const fz = -Math.cos(ring.facing);
      const before = (prev.x - ring.x) * fx + (prev.z - ring.z) * fz;
      const after = (plane.x - ring.x) * fx + (plane.z - ring.z) * fz;
      if (!(before < 0 && after >= 0)) return null;
      const lateral = Math.abs((plane.x - ring.x) * Math.cos(ring.facing) +
        (plane.z - ring.z) * Math.sin(ring.facing));
      const vertical = Math.abs(plane.y - ring.y);
      const offCentre = Math.hypot(lateral, vertical);
      if (offCentre > ring.r) return null;
      const centreBonus = Math.round(SCORE.ringCentreBonus * (1 - offCentre / ring.r));
      return { points: SCORE.ring + centreBonus, note: centreBonus > 200 ? 'Dead centre!' : 'Through the ring' };
    },
  };
}

function dropLeg(villageName, briefing) {
  const village = villageByName(villageName);
  return {
    kind: 'drop',
    title: `Parcel for ${villageName}`,
    briefing,
    target: { x: village.green.x, y: 60, z: village.green.z },
    village,
    // Scored when a dropped parcel comes to rest; see plane.js parcel physics.
    scoreDrop(parcel) {
      const d = distance2D(parcel.x, parcel.z, village.green.x, village.green.z);
      if (d <= village.green.r * 0.45) return { points: SCORE.dropBullseye, note: `Bullseye on ${villageName} green!`, done: true };
      if (d <= village.green.r) return { points: SCORE.dropNear, note: `Delivered to ${villageName}`, done: true };
      if (d <= village.green.r * 2.2) return { points: SCORE.dropFar, note: `Close enough — ${villageName} sends thanks`, done: true };
      return { points: 0, note: `Missed ${villageName} by ${Math.round(d)} m — drop another`, done: false };
    },
  };
}

function landingLeg() {
  return {
    kind: 'land',
    title: 'Land at the home strip',
    briefing: 'Bring her home: line up on the strip, slow and gentle, heading north.',
    target: { x: HOME_STRIP.x, y: 40, z: HOME_STRIP.z },
  };
}

export function buildSortie() {
  return [
    ringLeg('aldermere', 'Thread the Aldermere ring to open the run.'),
    dropLeg('Steinbrunn', 'Drop the Steinbrunn parcel on the village green (Space).'),
    ringLeg('pass', 'Climb for the High Pass ring — thermals help.'),
    dropLeg('Hochwald', 'Hochwald is waiting on its parcel. Mind the shoulders.'),
    dropLeg('Tarnwick', 'Last parcel: Tarnwick, at the head of the valley.'),
    ringLeg('lake', 'Southbound now — skim the Tarn ring over the lake.'),
    ringLeg('lumenfeld', 'One more hoop over Lumenfeld, then home.'),
    landingLeg(),
  ];
}

export function gradeFor(score) {
  if (score >= 4200) return { grade: 'S', word: 'Postmaster of the Peaks' };
  if (score >= 3400) return { grade: 'A', word: 'First-class flying' };
  if (score >= 2600) return { grade: 'B', word: 'A solid day\'s post' };
  if (score >= 1700) return { grade: 'C', word: 'The mail got through' };
  return { grade: 'D', word: 'Better than the mule train' };
}
