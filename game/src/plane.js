// Flight model: a forgiving arcade aeroplane with real trade-offs — throttle and
// pitch trade speed for height, banking turns you, slow flight stalls, thermals
// lift you for free, fuel and hull turn the sortie into decisions.

import { PLANE, WORLD } from './config.js';
import { HOME_STRIP, THERMALS } from './world.js';
import { terrainHeight, clampToWorld } from './terrain.js';
import { angleWrap, clamp } from './random.js';

export function newPlane() {
  return {
    x: 0, y: 210, z: 1620,          // airborne south of the strip, heading north
    heading: 0, pitch: 0, bank: 0,
    speed: PLANE.cruiseSpeed,
    throttle: 0.62,
    vy: 0,
    fuel: PLANE.startFuel,
    hull: PLANE.startHull,
    parcels: PLANE.parcels,
    stalled: false,
    grounded: false,
    propAngle: 0,
  };
}

export function forwardVector(plane) {
  return { x: Math.sin(plane.heading), z: -Math.cos(plane.heading) };
}

export function stepPlane(plane, input, dt, time) {
  const events = [];
  if (plane.grounded) return events;

  // Controls: pitch and bank ease toward what the pilot asks for.
  const pitchTarget = input.pitch * PLANE.maxPitch;
  const bankTarget = input.bank * PLANE.maxBank;
  plane.pitch += clamp(pitchTarget - plane.pitch, -dt * 1.6, dt * 1.6);
  plane.bank += clamp(bankTarget - plane.bank, -dt * 2.4, dt * 2.4);
  plane.throttle = clamp(plane.throttle + input.throttle * dt * 0.55, 0, 1);

  // Speed: engine pushes toward a throttle-set target, climbing bleeds it,
  // diving buys it back. No fuel, no push — you are a glider.
  const engineTarget = plane.fuel > 0
    ? 14 + plane.throttle * (PLANE.maxSpeed - 14)
    : 0;
  plane.speed += (engineTarget - plane.speed) * dt * 0.35;
  plane.speed -= Math.sin(plane.pitch) * dt * 13;
  plane.speed = clamp(plane.speed, 6, PLANE.maxSpeed + 14);

  // Stall: too slow and the nose drops until speed returns.
  const wasStalled = plane.stalled;
  plane.stalled = plane.speed < PLANE.minSpeed;
  if (plane.stalled) {
    plane.pitch = Math.max(plane.pitch - dt * 0.9, -0.55);
    if (!wasStalled) events.push({ type: 'stall' });
  }

  // Heading follows bank; faster flight turns wider, slow flight turns tight.
  const turnAuthority = clamp(plane.speed / PLANE.cruiseSpeed, 0.45, 1.15);
  plane.heading = angleWrap(
    plane.heading + Math.sin(plane.bank) * PLANE.turnRate * turnAuthority * dt,
  );

  // Vertical speed from pitch and speed, plus thermal lift, minus sink when slow.
  let vy = Math.sin(plane.pitch) * plane.speed * 0.55;
  if (plane.speed < PLANE.minSpeed + 6) vy -= (PLANE.minSpeed + 6 - plane.speed) * 0.55;
  plane.inThermal = false;
  for (const thermal of THERMALS) {
    const d = Math.hypot(plane.x - thermal.x, plane.z - thermal.z);
    if (d < thermal.r && plane.y < 620) {
      vy += thermal.lift * (1 - d / thermal.r);
      plane.inThermal = true;
    }
  }
  // Gentle valley wind, stronger with height, pushes the aircraft east.
  const wind = 1.6 + Math.max(0, plane.y - 200) * 0.006 + Math.sin(time * 0.23) * 0.8;
  plane.wind = wind;

  const fwd = forwardVector(plane);
  plane.x = clampToWorld(plane.x + (fwd.x * plane.speed + wind) * dt);
  plane.z = clampToWorld(plane.z + fwd.z * plane.speed * dt);
  plane.y += vy * dt;
  plane.vy = vy;
  if (plane.y > WORLD.ceiling) plane.y = WORLD.ceiling;
  plane.propAngle += dt * (6 + plane.throttle * 55);

  if (plane.fuel > 0) {
    plane.fuel = Math.max(0, plane.fuel - plane.throttle * PLANE.fuelBurn * dt);
    if (plane.fuel === 0) events.push({ type: 'fuel-empty' });
  }

  // Ground contact: on the strip, slow, level and aligned it is a landing;
  // anywhere else it is a scrape that costs hull, or a crash that ends the day.
  const ground = terrainHeight(plane.x, plane.z);
  if (plane.y <= ground + 2.2) {
    plane.y = ground + 2.2;
    const onStrip = Math.abs(plane.x - HOME_STRIP.x) < HOME_STRIP.width &&
      Math.abs(plane.z - HOME_STRIP.z) < HOME_STRIP.length / 2;
    const aligned = Math.abs(angleWrap(plane.heading - HOME_STRIP.heading)) < 0.35 ||
      Math.abs(angleWrap(plane.heading - HOME_STRIP.heading - Math.PI)) < 0.35;
    const gentle = vy > -7 && plane.speed < 34 && Math.abs(plane.bank) < 0.35;
    if (onStrip && aligned && gentle) {
      plane.grounded = true;
      events.push({ type: 'landed', gentle: vy > -3.5, speed: plane.speed });
    } else if (vy < -13 || plane.speed > 62) {
      plane.hull = 0;
      events.push({ type: 'crashed', where: onStrip ? 'the strip' : 'the mountainside' });
    } else {
      const damage = 6 + Math.max(0, -vy - 4) * 2.2 + Math.max(0, plane.speed - 38) * 0.5;
      plane.hull = Math.max(0, plane.hull - damage);
      plane.speed = Math.max(plane.speed * 0.72, PLANE.minSpeed + 4);
      plane.pitch = Math.max(plane.pitch, 0.18);
      plane.y = ground + 7;
      events.push({ type: 'scrape', damage: Math.round(damage) });
      if (plane.hull <= 0) events.push({ type: 'crashed', where: 'the valley floor' });
    }
  }
  return events;
}

// A dropped parcel keeps the aircraft's velocity, falls under gravity, and its
// little parachute opens after a second, capping the descent. Leading the target
// is the skill: at cruise you throw it well before the green.
export function dropParcel(plane) {
  if (plane.parcels <= 0) return null;
  plane.parcels -= 1;
  const fwd = forwardVector(plane);
  return {
    x: plane.x, y: plane.y - 2, z: plane.z,
    vx: fwd.x * plane.speed, vy: plane.vy - 1, vz: fwd.z * plane.speed,
    age: 0, landed: false, chute: false,
  };
}

export function stepParcel(parcel, dt) {
  if (parcel.landed) return;
  parcel.age += dt;
  parcel.chute = parcel.age > 0.9;
  parcel.vy -= (parcel.chute ? 4.2 : 9.8) * dt;
  if (parcel.chute) {
    parcel.vy = Math.max(parcel.vy, -8.5);
    parcel.vx *= 1 - dt * 0.38;
    parcel.vz *= 1 - dt * 0.38;
    parcel.vx += dt * 1.4; // drifts with the valley wind under canopy
  }
  parcel.x += parcel.vx * dt;
  parcel.y += parcel.vy * dt;
  parcel.z += parcel.vz * dt;
  const ground = terrainHeight(parcel.x, parcel.z);
  if (parcel.y <= ground + 1) {
    parcel.y = ground + 1;
    parcel.landed = true;
  }
}
