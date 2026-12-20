// Summit Post — game loop and sortie state. Title backdrop, the eight-leg mail
// run, parcel drops, landings (touch down at home any time to refuel and repair),
// scoring with a debrief, and staged screenshot scenes via ?shot= for the dossier.

import { SCORE } from './config.js';
import { createRenderer } from './render.js';
import { drawDebrief, drawHud, drawPause, drawTitle } from './hud.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { dropParcel, newPlane, stepParcel, stepPlane } from './plane.js';
import { buildSortie, gradeFor } from './missions.js';
import { terrainHeight } from './terrain.js';

const canvas = document.getElementById('game');
const statusLine = document.getElementById('status');
const renderer = createRenderer(canvas);
const ctx = canvas.getContext('2d');
const audio = createAudio();

const game = {
  mode: 'title', // title | flying | paused | debrief | shot
  plane: newPlane(),
  legs: buildSortie(),
  legIndex: 0,
  parcels: [],
  particles: [],
  score: 0,
  breakdown: { rings: 0, drops: 0, landing: 0 },
  elapsed: 0,
  time: 0,
  cameraMode: 'chase',
  toast: null,
  result: null,
  titleAngle: 0.6,
  exhaustTimer: 0,
};

function objective() {
  return game.legs[game.legIndex] || null;
}

function announce(text) {
  statusLine.textContent = text;
}

function toast(text, colour) {
  game.toast = { text, colour, until: game.time + 3.4 };
  announce(text);
}

function burst(x, y, z, colour, count = 26, speed = 13) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const up = Math.random() * 0.9;
    game.particles.push({
      x, y, z,
      vx: Math.cos(a) * speed * Math.random(),
      vy: up * speed,
      vz: Math.sin(a) * speed * Math.random(),
      life: 0.9 + Math.random() * 0.7,
      colour,
      size: 1.1 + Math.random() * 1.6,
    });
  }
}

function resetSortie() {
  game.plane = newPlane();
  game.legs = buildSortie();
  game.legIndex = 0;
  game.parcels = [];
  game.particles = [];
  game.score = 0;
  game.breakdown = { rings: 0, drops: 0, landing: 0 };
  game.elapsed = 0;
  game.result = null;
  game.toast = null;
}

function startSortie() {
  audio.start();
  resetSortie();
  game.mode = 'flying';
  toast('Leg 1 — thread the Aldermere ring', '#ffd97a');
}

function advanceLeg() {
  game.legIndex += 1;
  const next = objective();
  if (next) announce(`Next leg: ${next.title}. ${next.briefing}`);
}

function finishSortie(won, headline, landingPoints = 0) {
  const plane = game.plane;
  const fuelBonus = won ? Math.round(plane.fuel) * SCORE.fuelPerPercent : 0;
  const hullBonus = won ? Math.round(plane.hull) * SCORE.hullPerPercent : 0;
  const timeBonus = won
    ? Math.max(0, Math.round((SCORE.parSeconds - game.elapsed) * SCORE.timePerSecond))
    : 0;
  game.breakdown.landing = landingPoints;
  game.score += landingPoints + fuelBonus + hullBonus + timeBonus;
  const { grade, word } = gradeFor(game.score);
  game.result = {
    won,
    headline,
    grade: won ? grade : '—',
    score: game.score,
    rows: [
      ['Mail rings threaded', String(game.breakdown.rings)],
      ['Parcels delivered', String(game.breakdown.drops)],
      ['Landing', String(landingPoints)],
      ['Fuel remaining bonus', String(fuelBonus)],
      ['Hull intact bonus', String(hullBonus)],
      ['Time bonus', String(timeBonus)],
      ['Sortie time', `${Math.floor(game.elapsed / 60)}:${String(Math.floor(game.elapsed % 60)).padStart(2, '0')}`],
      ['Postmaster\'s verdict', won ? word : 'The valley keeps the mail'],
    ],
  };
  game.mode = 'debrief';
  announce(`${headline} Final score ${game.score}.`);
}

function handlePlaneEvents(events) {
  const plane = game.plane;
  for (const event of events) {
    if (event.type === 'stall') {
      audio.stall();
      toast('Stall! Nose down, add power', '#e5484d');
    } else if (event.type === 'fuel-empty') {
      toast('Out of fuel — glide for the home strip', '#e5484d');
    } else if (event.type === 'scrape') {
      audio.scrape();
      burst(plane.x, plane.y, plane.z, '#ffb02e', 20, 10);
      toast(`Scraped the ground — hull −${event.damage}%`, '#e5484d');
    } else if (event.type === 'crashed') {
      audio.crashed();
      burst(plane.x, plane.y + 2, plane.z, '#e5484d', 46, 18);
      burst(plane.x, plane.y + 2, plane.z, '#5d564d', 30, 12);
      finishSortie(false, `Down on ${event.where}. The postmaster sends a mule.`);
    } else if (event.type === 'landed') {
      audio.landed();
      burst(plane.x, plane.y, plane.z, '#d9c49a', 24, 7);
      const leg = objective();
      if (leg && leg.kind === 'land') {
        const points = SCORE.landingBase + (event.gentle ? SCORE.landingGentleBonus : 0);
        finishSortie(true, event.gentle
          ? 'A feather-soft landing. Every letter home.'
          : 'Down safe, if a little firmly. Every letter home.', points);
      } else {
        // A mid-run touchdown at home: refuel, patch the hull, restock parcels.
        plane.fuel = 100;
        plane.hull = Math.min(100, plane.hull + 45);
        plane.parcels = Math.max(plane.parcels, 4);
        toast('Refuelled and patched — throttle up (Shift) to take off again', '#7fc4dd');
      }
    }
  }
}

function tryDrop() {
  if (game.mode !== 'flying' || game.plane.grounded) return;
  const parcel = dropParcel(game.plane);
  if (!parcel) {
    toast('No parcels left in the hold', '#e5484d');
    return;
  }
  game.parcels.push(parcel);
  announce(`Parcel away. ${game.plane.parcels} left.`);
}

const input = createInput(canvas, {
  onDrop: tryDrop,
  onConfirm() {
    if (game.mode === 'title' || game.mode === 'debrief') startSortie();
  },
  onClick() {
    audio.start();
    if (game.mode === 'title' || game.mode === 'debrief') startSortie();
    else if (game.mode === 'flying') tryDrop();
  },
  onCamera() {
    game.cameraMode = game.cameraMode === 'chase' ? 'cockpit' : 'chase';
    announce(`${game.cameraMode} camera`);
  },
  onPause() {
    if (game.mode === 'flying') game.mode = 'paused';
    else if (game.mode === 'paused') game.mode = 'flying';
  },
  onMute() {
    const muted = audio.toggleMute();
    toast(muted ? 'Sound off' : 'Sound on', '#cfe6f5');
  },
});

function stepFlying(dt) {
  const plane = game.plane;
  const controls = input.read();
  game.elapsed += dt;

  if (plane.grounded) {
    // Parked at home between legs; throttle up rolls her back into the sky.
    plane.throttle = Math.max(0, Math.min(1, plane.throttle + controls.throttle * dt * 0.55));
    plane.propAngle += dt * (4 + plane.throttle * 40);
    if (plane.throttle > 0.72) {
      plane.grounded = false;
      plane.speed = 33;
      plane.pitch = 0.16;
      plane.y += 4;
      toast('Airborne again — the mail waits for no one', '#ffd97a');
    }
    audio.update(plane, false);
    return;
  }

  const prev = { x: plane.x, y: plane.y, z: plane.z };
  const events = stepPlane(plane, controls, dt, game.time);
  handlePlaneEvents(events);
  if (game.mode !== 'flying') return;

  // Ring legs test the crossing; drop legs score parcels as they land.
  const leg = objective();
  if (leg && leg.kind === 'ring') {
    const result = leg.test(plane, prev);
    if (result) {
      game.score += result.points;
      game.breakdown.rings += result.points;
      audio.ring();
      burst(leg.ring.x, leg.ring.y, leg.ring.z, '#ffd97a', 34, 15);
      toast(`${result.note}  +${result.points}`, '#ffd97a');
      advanceLeg();
    }
  }

  for (const parcel of game.parcels) {
    const wasFlying = !parcel.landed;
    stepParcel(parcel, dt);
    if (wasFlying && parcel.landed) {
      burst(parcel.x, parcel.y + 1, parcel.z, '#d9c49a', 12, 5);
      const current = objective();
      if (current && current.kind === 'drop') {
        const result = current.scoreDrop(parcel);
        if (result.done) {
          game.score += result.points;
          game.breakdown.drops += result.points;
          audio.delivered();
          burst(parcel.x, parcel.y + 3, parcel.z, '#69a854', 30, 11);
          toast(`${result.note}  +${result.points}`, '#a8e063');
          advanceLeg();
        } else {
          audio.missed();
          toast(result.note, '#ffb02e');
          if (plane.parcels <= 0 && !game.parcels.some((p) => !p.landed)) {
            toast(`${current.village.name} will have to wait — moving on`, '#e5484d');
            advanceLeg();
          }
        }
      } else {
        toast('Parcel down — but that was not the leg', '#cfe6f5');
      }
    }
  }
  game.parcels = game.parcels.filter((p) => !p.landed || game.time - (p.landedAt || 0) < 999);
  for (const parcel of game.parcels) {
    if (parcel.landed && !parcel.landedAt) parcel.landedAt = game.time;
  }
  game.parcels = game.parcels.filter((p) => !p.landed || game.time - p.landedAt < 25);

  // Exhaust puffs and thermal sparkles sell the air.
  game.exhaustTimer -= dt;
  if (game.exhaustTimer <= 0 && plane.fuel > 0) {
    game.exhaustTimer = 0.09;
    game.particles.push({
      x: plane.x, y: plane.y - 1, z: plane.z,
      vx: (Math.random() - 0.5) * 2, vy: -1.5, vz: (Math.random() - 0.5) * 2,
      life: 0.55, colour: 'rgba(240,244,248,0.8)', size: 0.9,
    });
  }
  if (plane.inThermal && Math.random() < dt * 14) {
    game.particles.push({
      x: plane.x + (Math.random() - 0.5) * 60,
      y: plane.y - 24,
      z: plane.z + (Math.random() - 0.5) * 60,
      vx: 0, vy: 11, vz: 0,
      life: 1.1, colour: '#bfe6f5', size: 1.3,
    });
  }
  audio.update(plane, true);
}

function stepTitle(dt) {
  // The mail plane circles the valley behind the title, on autopilot.
  game.titleAngle += dt * 0.055;
  const plane = game.plane;
  const radius = 600;
  plane.x = Math.cos(game.titleAngle) * radius;
  plane.z = 120 + Math.sin(game.titleAngle) * radius;
  plane.y = 335 + Math.sin(game.time * 0.4) * 26;
  plane.heading = Math.atan2(-Math.sin(game.titleAngle), -Math.cos(game.titleAngle)) + Math.PI;
  plane.bank = 0.34;
  plane.pitch = 0.03;
  plane.speed = 44;
  plane.propAngle += dt * 42;
}

function stepParticles(dt) {
  for (const particle of game.particles) {
    particle.life -= dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.z += particle.vz * dt;
    particle.vy -= dt * 4.5;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
}

// Staged, frozen scenes for the dossier screenshots (?shot=cover|cockpit|drop|end|title).
// Real renders of this code with the aircraft placed mid-leg; nothing is composited.
function stageShot(name) {
  resetSortie();
  game.mode = 'shot';
  game.time = 12.3;
  const plane = game.plane;
  if (name === 'cover') {
    Object.assign(plane, { x: -262, y: 156, z: 872, heading: 0.02, bank: -0.16, pitch: 0.02, speed: 47, throttle: 0.66, fuel: 88, hull: 100, parcels: 6, vy: 1.2 });
    game.legIndex = 0;
    game.score = 0;
    game.elapsed = 38;
  } else if (name === 'cockpit') {
    Object.assign(plane, { x: 6, y: 128, z: 1740, heading: -0.02, bank: 0.05, pitch: -0.06, speed: 31, throttle: 0.34, fuel: 41, hull: 92, parcels: 1, vy: -2.4 });
    game.legIndex = 7;
    game.score = 3310;
    game.elapsed = 372;
    game.cameraMode = 'cockpit';
  } else if (name === 'drop') {
    Object.assign(plane, { x: 238, y: 152, z: 96, heading: 0.09, bank: 0.2, pitch: 0.01, speed: 42, throttle: 0.58, fuel: 71, hull: 100, parcels: 5, vy: 0.4 });
    game.legIndex = 1;
    game.score = 640;
    game.elapsed = 121;
    game.parcels = [{
      x: 298, y: 102, z: -58, vx: 2, vy: -6, vz: -9, age: 2.4, landed: false, chute: true,
    }];
  } else if (name === 'end') {
    Object.assign(plane, {
      x: 0, z: 1120, heading: 0, bank: 0, pitch: 0, speed: 0, throttle: 0,
      fuel: 38, hull: 92, parcels: 1, vy: 0, grounded: true,
    });
    plane.y = terrainHeight(plane.x, plane.z) + 2.2;
    game.legIndex = 7;
    game.elapsed = 396;
    game.breakdown = { rings: 2380, drops: 1660, landing: 0 };
    game.score = 4040;
    finishSortie(true, 'A feather-soft landing. Every letter home.', 850);
    game.mode = 'shot';
    game.result = { ...game.result };
  } else { // title
    game.mode = 'shot';
    stepTitle(0);
    game.shotTitle = true;
  }
  game.toast = null;
}

const shotName = new URLSearchParams(window.location.search).get('shot');
if (shotName) stageShot(shotName);

let lastTimestamp = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  if (game.mode !== 'shot') game.time += dt;

  if (game.mode === 'title') stepTitle(dt);
  else if (game.mode === 'flying') stepFlying(dt);
  if (game.mode !== 'paused' && game.mode !== 'shot') stepParticles(dt);

  const controls = game.mode === 'flying' ? input.read() : { pitch: 0, bank: 0, throttle: 0 };
  renderer.draw({
    plane: game.plane,
    objective: game.mode === 'title' ? null : objective(),
    parcels: game.parcels,
    particles: game.particles,
    time: game.time,
    cameraMode: game.cameraMode,
    input: controls,
  });

  const { width, height } = renderer;
  if (game.mode === 'title' || game.shotTitle) {
    drawTitle(ctx, width, height, game.time);
  } else if (game.mode === 'debrief' || (game.mode === 'shot' && game.result)) {
    // Debrief stands alone over the parked aircraft — no HUD clutter behind it.
    drawDebrief(ctx, width, height, game.result, game.time);
  } else {
    drawHud(ctx, width, height, hudState());
    if (game.mode === 'paused') drawPause(ctx, width, height);
  }
  requestAnimationFrame(frame);
}

function hudState() {
  return {
    plane: game.plane,
    objective: objective(),
    legIndex: Math.min(game.legIndex, game.legs.length - 1),
    legCount: game.legs.length,
    score: game.score,
    elapsed: game.elapsed,
    toast: game.toast,
    time: game.time,
    cameraMode: game.cameraMode,
  };
}

// A read-only handle so automated play-tests can watch the sortie state.
window.__summitPost = game;

requestAnimationFrame(frame);
