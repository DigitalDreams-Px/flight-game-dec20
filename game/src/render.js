// Renderer: a hand-rolled perspective painter on a 2D canvas. The valley mesh,
// villages, pines, rings and clouds are projected from the aircraft's chase or
// cockpit camera and drawn far-to-near; the aeroplane itself is drawn last,
// big in frame, banking and pitching with the flight model.

import { PALETTE, WORLD } from './config.js';
import { terrainHeight, terrainColour, treeAt } from './terrain.js';
import { CLOUDS, HOME_STRIP, RINGS, THERMALS, VILLAGES } from './world.js';
import { hash2 } from './random.js';

const TREES = (() => {
  const trees = [];
  const span = Math.ceil((WORLD.half * 2) / 46);
  for (let gx = -span / 2; gx < span / 2; gx++) {
    for (let gz = -span / 2; gz < span / 2; gz++) {
      const tree = treeAt(gx, gz);
      if (tree) trees.push(tree);
    }
  }
  return trees;
})();

const heightCache = new Map();

function mixColour(hex, other, t) {
  const a = parseInt(hex.slice(1), 16);
  const b = parseInt(other.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t);
  const g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t);
  const bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * t);
  return `rgb(${r},${g},${bl})`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let cam = null;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  function setCamera(plane, mode) {
    const fwd = { x: Math.sin(plane.heading), z: -Math.cos(plane.heading) };
    const right = { x: Math.cos(plane.heading), z: Math.sin(plane.heading) };
    if (mode === 'cockpit') {
      cam = {
        x: plane.x + fwd.x * 1.5, y: plane.y + 2.1, z: plane.z + fwd.z * 1.5,
        fwd, right, pitch: plane.pitch * 0.82, roll: plane.bank * 0.8,
      };
    } else {
      const back = 30;
      cam = {
        x: plane.x - fwd.x * back, y: plane.y + 8.5 - plane.pitch * 9, z: plane.z - fwd.z * back,
        fwd, right, pitch: plane.pitch * 0.5 - 0.045, roll: plane.bank * 0.48,
      };
    }
    cam.focal = height * 0.94;
    cam.cx = width / 2;
    cam.cy = height * (mode === 'cockpit' ? 0.46 : 0.44);
  }

  // World point to screen; null when behind the camera.
  function project(x, y, z) {
    const dx = x - cam.x;
    const dy = y - cam.y;
    const dz = z - cam.z;
    const cz = dx * cam.fwd.x + dz * cam.fwd.z;
    if (cz < 2.5) return null;
    const cx = dx * cam.right.x + dz * cam.right.z;
    const cy = dy - cz * Math.tan(cam.pitch);
    let sx = cam.cx + (cx / cz) * cam.focal;
    let sy = cam.cy - (cy / cz) * cam.focal;
    if (cam.roll !== 0) {
      const cos = Math.cos(-cam.roll);
      const sin = Math.sin(-cam.roll);
      const ox = sx - cam.cx;
      const oy = sy - cam.cy;
      sx = cam.cx + ox * cos - oy * sin;
      sy = cam.cy + ox * sin + oy * cos;
    }
    return { x: sx, y: sy, depth: cz, scale: cam.focal / cz };
  }

  function polygon(points, fill) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  function drawSky(plane) {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, PALETTE.skyTop);
    grad.addColorStop(0.52, PALETTE.skyMid);
    grad.addColorStop(0.78, PALETTE.skyHorizon);
    grad.addColorStop(1, '#cfe4dd');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    // Morning sun in the south-east; it wheels around as you turn.
    const sun = project(plane.x + 2600, plane.y + 1500, plane.z + 3400);
    if (sun) {
      const glow = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, 190);
      glow.addColorStop(0, 'rgba(255,243,196,0.95)');
      glow.addColorStop(0.18, 'rgba(255,230,160,0.55)');
      glow.addColorStop(1, 'rgba(255,230,160,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sun.x - 200, sun.y - 200, 400, 400);
      ctx.beginPath();
      ctx.arc(sun.x, sun.y, 30, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.sun;
      ctx.fill();
    }
  }

  function drawTerrain(plane) {
    const cell = WORLD.cell;
    const range = WORLD.viewRange;
    const x0 = Math.floor((plane.x - range) / cell) * cell;
    const x1 = plane.x + range;
    const z0 = Math.floor((plane.z - range) / cell) * cell;
    const z1 = plane.z + range;
    // The heightfield never changes, so cache grid heights across frames.
    if (heightCache.size > 60000) heightCache.clear();
    const heightAt = (x, z) => {
      const key = `${x},${z}`;
      let h = heightCache.get(key);
      if (h === undefined) {
        h = terrainHeight(x, z);
        heightCache.set(key, h);
      }
      return h;
    };
    const quads = [];
    for (let x = x0; x < x1; x += cell) {
      for (let z = z0; z < z1; z += cell) {
        const mx = x + cell / 2;
        const mz = z + cell / 2;
        const dist = Math.hypot(mx - plane.x, mz - plane.z);
        if (dist > range) continue;
        const corners = [
          [x, z], [x + cell, z], [x + cell, z + cell], [x, z + cell],
        ].map(([px, pz]) => ({ px, pz, h: heightAt(px, pz) }));
        const points = corners.map((c) => project(c.px, c.h, c.pz));
        if (points.some((p) => p === null)) continue;
        const hAvg = corners.reduce((sum, c) => sum + c.h, 0) / 4;
        const slope = Math.max(...corners.map((c) => c.h)) - Math.min(...corners.map((c) => c.h));
        quads.push({
          points,
          depth: points.reduce((sum, p) => sum + p.depth, 0) / 4,
          colour: terrainColour(mx, mz, hAvg, slope / cell),
        });
      }
    }
    quads.sort((a, b) => b.depth - a.depth);
    for (const quad of quads) {
      const fog = Math.min(0.72, Math.max(0, (quad.depth - 700) / 2600));
      polygon(quad.points, fog > 0.02 ? mixColour(quad.colour, '#c8dde6', fog) : quad.colour);
    }
  }

  function drawRunway() {
    const { x, z, length, width: stripWidth } = HOME_STRIP;
    const y = terrainHeight(x, z) + 0.6;
    const hw = stripWidth / 2;
    const hl = length / 2;
    const corners = [
      project(x - hw, y, z - hl), project(x + hw, y, z - hl),
      project(x + hw, y, z + hl), project(x - hw, y, z + hl),
    ];
    if (corners.some((p) => p === null)) return;
    polygon(corners, PALETTE.runway);
    // Threshold bars and centreline dashes, drawn as ground quads.
    const paint = (cx, cz, w, l, colour) => {
      const pts = [
        project(cx - w / 2, y + 0.15, cz - l / 2), project(cx + w / 2, y + 0.15, cz - l / 2),
        project(cx + w / 2, y + 0.15, cz + l / 2), project(cx - w / 2, y + 0.15, cz + l / 2),
      ];
      if (pts.every((p) => p !== null)) polygon(pts, colour);
    };
    for (let i = -2; i <= 2; i++) paint(x + i * 6.4, z - hl + 16, 3.4, 26, PALETTE.runwayLine);
    for (let i = -2; i <= 2; i++) paint(x + i * 6.4, z + hl - 16, 3.4, 26, PALETTE.runwayLine);
    for (let dz = -hl + 55; dz < hl - 40; dz += 44) paint(x, z + dz, 1.8, 22, PALETTE.runwayLine);
    // Edge lights and the little terminal hut with its windsock.
    ctx.fillStyle = '#ffd97a';
    for (let dz = -hl; dz <= hl; dz += 57) {
      for (const side of [-1, 1]) {
        const p = project(x + side * (hw + 3), y + 1.6, z + dz);
        if (p) { ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.4, p.scale * 0.8), 0, Math.PI * 2); ctx.fill(); }
      }
    }
    drawHouse({ x: x + 52, z: z + 60, w: 26, d: 16, h: 10, rot: 0, wall: '#f2e6cf' }, '#a8433a');
    const sockBase = project(x - 34, y, z + 40);
    const sockTop = project(x - 34, y + 13, z + 40);
    if (sockBase && sockTop) {
      ctx.strokeStyle = '#e8e2d2';
      ctx.lineWidth = Math.max(1, sockBase.scale * 0.35);
      ctx.beginPath(); ctx.moveTo(sockBase.x, sockBase.y); ctx.lineTo(sockTop.x, sockTop.y); ctx.stroke();
      const sockTip = project(x - 34 + 9, y + 12, z + 40);
      if (sockTip) {
        ctx.strokeStyle = '#e5484d';
        ctx.lineWidth = Math.max(2, sockBase.scale * 1.1);
        ctx.beginPath(); ctx.moveTo(sockTop.x, sockTop.y); ctx.lineTo(sockTip.x, sockTip.y); ctx.stroke();
      }
    }
  }

  function drawHouse(house, roofColour) {
    const ground = terrainHeight(house.x, house.z);
    const cos = Math.cos(house.rot);
    const sin = Math.sin(house.rot);
    const local = (lx, ly, lz) => project(
      house.x + lx * cos - lz * sin,
      ground + ly,
      house.z + lx * sin + lz * cos,
    );
    const hw = house.w / 2;
    const hd = house.d / 2;
    const faces = [];
    const wall = (a, b, c, d, colour) => {
      const pts = [a, b, c, d];
      if (pts.every((p) => p !== null)) {
        faces.push({ pts, colour, depth: pts.reduce((s, p) => s + p.depth, 0) / 4 });
      }
    };
    const shade = mixColour(house.wall.startsWith('#') ? house.wall : '#f2e6cf', '#8a7a63', 0.28);
    wall(local(-hw, 0, hd), local(hw, 0, hd), local(hw, house.h, hd), local(-hw, house.h, hd), house.wall);
    wall(local(hw, 0, -hd), local(-hw, 0, -hd), local(-hw, house.h, -hd), local(hw, house.h, -hd), shade);
    wall(local(hw, 0, hd), local(hw, 0, -hd), local(hw, house.h, -hd), local(hw, house.h, hd), shade);
    wall(local(-hw, 0, -hd), local(-hw, 0, hd), local(-hw, house.h, hd), local(-hw, house.h, -hd), house.wall);
    const ridge = house.h + house.d * 0.42;
    wall(local(-hw - 1, house.h, hd + 1), local(hw + 1, house.h, hd + 1), local(hw + 1, ridge, 0), local(-hw - 1, ridge, 0), roofColour);
    wall(local(hw + 1, house.h, -hd - 1), local(-hw - 1, house.h, -hd - 1), local(-hw - 1, ridge, 0), local(hw + 1, ridge, 0), mixColour(roofColour, '#2c2118', 0.25));
    faces.sort((a, b) => b.depth - a.depth);
    for (const face of faces) polygon(face.pts, face.colour);
    // Lit windows on the nearest wall, when close enough to read.
    const centre = project(house.x, ground + house.h * 0.55, house.z);
    if (centre && centre.depth < 620) {
      ctx.fillStyle = '#ffd97a';
      const s = Math.max(1.6, centre.scale * 1.5);
      for (const off of [-0.28, 0, 0.28]) {
        ctx.fillRect(centre.x + off * house.w * centre.scale - s / 2, centre.y - s / 2, s, s * 1.25);
      }
    }
  }

  function drawVillage(village, plane) {
    if (Math.hypot(village.x - plane.x, village.z - plane.z) > 2400) return;
    const sorted = [...village.buildings].sort((a, b) =>
      Math.hypot(b.x - plane.x, b.z - plane.z) - Math.hypot(a.x - plane.x, a.z - plane.z));
    for (const house of sorted) drawHouse(house, village.roof);
    // Church spire: the landmark you navigate by.
    const { church } = village;
    const ground = terrainHeight(church.x, church.z);
    const base = project(church.x, ground, church.z);
    const top = project(church.x, ground + church.h, church.z);
    const tip = project(church.x, ground + church.h + 13, church.z);
    if (base && top && tip) {
      const w = Math.max(2, base.scale * 5);
      polygon([
        { x: base.x - w, y: base.y }, { x: base.x + w, y: base.y },
        { x: top.x + w * 0.8, y: top.y }, { x: top.x - w * 0.8, y: top.y },
      ], '#efe3c8');
      polygon([
        { x: top.x - w, y: top.y }, { x: top.x + w, y: top.y }, { x: tip.x, y: tip.y },
      ], '#3f5a52');
    }
  }

  function drawTrees(plane) {
    const near = [];
    for (const tree of TREES) {
      const d = Math.hypot(tree.x - plane.x, tree.z - plane.z);
      if (d < 1150) near.push({ tree, d });
    }
    near.sort((a, b) => b.d - a.d);
    for (const { tree } of near) {
      const base = project(tree.x, tree.h, tree.z);
      const top = project(tree.x, tree.h + tree.size, tree.z);
      if (!base || !top) continue;
      const w = Math.max(1.2, base.scale * tree.size * 0.34);
      const tint = hash2(tree.x, tree.z);
      ctx.fillStyle = tint > 0.5 ? '#24522f' : '#2f6b3c';
      ctx.beginPath();
      ctx.moveTo(base.x - w, base.y);
      ctx.lineTo(base.x + w, base.y);
      ctx.lineTo(top.x, top.y);
      ctx.closePath();
      ctx.fill();
      if (base.depth < 420) { // trunk + a second tier up close
        ctx.fillStyle = '#5d4630';
        ctx.fillRect(base.x - w * 0.12, base.y - w * 0.5, w * 0.24, w * 0.5);
        ctx.fillStyle = '#35754a';
        ctx.beginPath();
        ctx.moveTo(base.x - w * 0.68, base.y - (base.y - top.y) * 0.42);
        ctx.lineTo(base.x + w * 0.68, base.y - (base.y - top.y) * 0.42);
        ctx.lineTo(top.x, top.y);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  function drawRing(ring, active, time) {
    const points = [];
    const right = { x: Math.cos(ring.facing), z: Math.sin(ring.facing) };
    for (let i = 0; i <= 44; i++) {
      const a = (i / 44) * Math.PI * 2;
      const p = project(
        ring.x + right.x * Math.cos(a) * ring.r,
        ring.y + Math.sin(a) * ring.r,
        ring.z + right.z * Math.cos(a) * ring.r,
      );
      if (!p) return;
      points.push(p);
    }
    const centre = project(ring.x, ring.y, ring.z);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (const p of points) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    if (active) {
      ctx.shadowColor = PALETTE.ringGlow;
      ctx.shadowBlur = 22 + Math.sin(time * 4) * 7;
      ctx.strokeStyle = PALETTE.ring;
      ctx.lineWidth = Math.max(3, centre.scale * 2.6);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,217,122,0.85)';
      ctx.lineWidth = Math.max(1.4, centre.scale * 1.1);
      ctx.stroke();
      // Chevrons on the hoop pointing the way through.
      ctx.fillStyle = PALETTE.ringGlow;
      for (let i = 0; i < 8; i++) {
        const p = points[Math.floor((i / 8) * 44)];
        const s = Math.max(3, centre.scale * 2.2);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - s);
        ctx.lineTo(p.x + s * 0.8, p.y + s * 0.7);
        ctx.lineTo(p.x - s * 0.8, p.y + s * 0.7);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      ctx.strokeStyle = 'rgba(255,176,46,0.4)';
      ctx.lineWidth = Math.max(2, centre.scale * 1.6);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawDropTarget(village, time) {
    const { green } = village;
    const ground = terrainHeight(green.x, green.z) + 0.8;
    for (const [radius, colour] of [[green.r, 'rgba(229,72,77,0.85)'], [green.r * 0.62, 'rgba(246,234,210,0.9)'], [green.r * 0.3, 'rgba(229,72,77,0.95)']]) {
      const points = [];
      let ok = true;
      for (let i = 0; i <= 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        const p = project(green.x + Math.cos(a) * radius, ground, green.z + Math.sin(a) * radius);
        if (!p) { ok = false; break; }
        points.push(p);
      }
      if (!ok) continue;
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (const p of points) ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.strokeStyle = colour;
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    // Beacon of light so the green reads from altitude, plus a waving flag.
    const base = project(green.x, ground, green.z);
    const top = project(green.x, ground + 190, green.z);
    if (base && top) {
      const grad = ctx.createLinearGradient(base.x, base.y, top.x, top.y);
      grad.addColorStop(0, 'rgba(229,72,77,0.4)');
      grad.addColorStop(1, 'rgba(229,72,77,0)');
      ctx.fillStyle = grad;
      const w = Math.max(3, base.scale * 7);
      ctx.fillRect(base.x - w / 2, top.y, w, base.y - top.y);
      ctx.fillStyle = PALETTE.target;
      const wave = Math.sin(time * 6) * 3;
      ctx.beginPath();
      ctx.moveTo(base.x, base.y - Math.max(10, base.scale * 16));
      ctx.lineTo(base.x + Math.max(12, base.scale * 18), base.y - Math.max(8, base.scale * 13) + wave);
      ctx.lineTo(base.x, base.y - Math.max(5, base.scale * 9));
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawThermals(time) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    for (const thermal of THERMALS) {
      const ground = terrainHeight(thermal.x, thermal.z);
      for (let i = 0; i < 3; i++) {
        const liftPhase = ((time * 0.14 + i / 3) % 1);
        const y = ground + 30 + liftPhase * 330;
        const radius = thermal.r * (0.35 + liftPhase * 0.4);
        const points = [];
        let ok = true;
        for (let j = 0; j <= 24; j++) {
          const a = (j / 24) * Math.PI * 2 + time * 0.7;
          const p = project(thermal.x + Math.cos(a) * radius, y, thermal.z + Math.sin(a) * radius);
          if (!p) { ok = false; break; }
          points.push(p);
        }
        if (!ok) continue;
        ctx.globalAlpha = 0.32 * (1 - liftPhase);
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        for (const p of points) ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawClouds(plane) {
    const sorted = [...CLOUDS].sort((a, b) =>
      Math.hypot(b.x - plane.x, b.z - plane.z) - Math.hypot(a.x - plane.x, a.z - plane.z));
    for (const cloud of sorted) {
      const centre = project(cloud.x, cloud.y, cloud.z);
      if (!centre || centre.depth > 4200) continue;
      const r = cloud.r * centre.scale;
      if (r < 6) continue;
      ctx.save();
      ctx.globalAlpha = Math.min(0.82, 1300 / centre.depth);
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < cloud.puffs; i++) {
        const off = (hash2(cloud.seed + i, i * 3) - 0.5) * r * 1.5;
        const lift = (hash2(i, cloud.seed) - 0.5) * r * 0.34;
        ctx.beginPath();
        ctx.ellipse(centre.x + off, centre.y + lift, r * (0.42 + hash2(i * 7, cloud.seed) * 0.3), r * 0.24, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(190,214,230,0.55)';
      ctx.beginPath();
      ctx.ellipse(centre.x, centre.y + r * 0.16, r * 0.78, r * 0.17, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawParcels(parcels) {
    for (const parcel of parcels) {
      const p = project(parcel.x, parcel.y, parcel.z);
      if (!p) continue;
      const s = Math.max(4, p.scale * 3.4);
      if (parcel.chute && !parcel.landed) {
        ctx.fillStyle = '#e5484d';
        ctx.beginPath();
        ctx.arc(p.x, p.y - s * 2.1, s * 1.9, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(40,40,50,0.7)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(p.x - s * 1.9, p.y - s * 2.1); ctx.lineTo(p.x, p.y);
        ctx.moveTo(p.x + s * 1.9, p.y - s * 2.1); ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      ctx.fillStyle = '#b07a2e';
      ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s * 0.8);
      ctx.fillStyle = '#f6ead2';
      ctx.fillRect(p.x - s / 2, p.y - s * 0.08, s, s * 0.16);
    }
  }

  function drawParticles(particles) {
    for (const particle of particles) {
      const p = project(particle.x, particle.y, particle.z);
      if (!p) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, particle.life));
      ctx.fillStyle = particle.colour;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.6, p.scale * particle.size), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // The mail plane, chase view: cream and red, big in frame, prop a-blur.
  function drawPlaneChase(plane, time) {
    const cx = width / 2;
    const cy = height * 0.585 + plane.pitch * height * 0.05;
    const span = Math.min(width, height) * 0.52;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(plane.bank * 0.92);
    const u = span / 100; // one unit ≈ 1% of wingspan
    // Tailplane and fin.
    ctx.fillStyle = PALETTE.planeRed;
    ctx.beginPath();
    ctx.moveTo(-17 * u, 13 * u); ctx.lineTo(17 * u, 13 * u);
    ctx.lineTo(13 * u, 17.5 * u); ctx.lineTo(-13 * u, 17.5 * u);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-2.4 * u, 15 * u); ctx.lineTo(0, 1.5 * u); ctx.lineTo(2.4 * u, 15 * u);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = PALETTE.planeCream;
    ctx.beginPath();
    ctx.moveTo(-1.1 * u, 14.6 * u); ctx.lineTo(0, 4.5 * u); ctx.lineTo(1.1 * u, 14.6 * u);
    ctx.closePath(); ctx.fill();
    // Wings with dihedral, red tips, cream centres, roundels.
    for (const side of [-1, 1]) {
      ctx.fillStyle = PALETTE.planeCream;
      ctx.beginPath();
      ctx.moveTo(side * 4 * u, 2.5 * u);
      ctx.lineTo(side * 50 * u, -4.5 * u);
      ctx.lineTo(side * 50 * u, 1.5 * u);
      ctx.lineTo(side * 5 * u, 8.5 * u);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = PALETTE.planeRed;
      ctx.beginPath();
      ctx.moveTo(side * 40 * u, -3.2 * u);
      ctx.lineTo(side * 50 * u, -4.5 * u);
      ctx.lineTo(side * 50 * u, 1.5 * u);
      ctx.lineTo(side * 40 * u, 2.8 * u);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(38,49,61,0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(side * 14 * u, 0.6 * u); ctx.lineTo(side * 14 * u, 6.4 * u);
      ctx.moveTo(side * 28 * u, -1.2 * u); ctx.lineTo(side * 28 * u, 4.6 * u);
      ctx.stroke();
      ctx.fillStyle = '#2e6fb7';
      ctx.beginPath();
      ctx.ellipse(side * 33 * u, 1.4 * u, 4.6 * u, 2.5 * u, side * -0.13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f6ead2';
      ctx.beginPath();
      ctx.ellipse(side * 33 * u, 1.4 * u, 2.2 * u, 1.2 * u, side * -0.13, 0, Math.PI * 2);
      ctx.fill();
    }
    // Fuselage tapering to the tail, engine cowling at the nose.
    const bodyGrad = ctx.createLinearGradient(0, -14 * u, 0, 18 * u);
    bodyGrad.addColorStop(0, '#fdf6e3');
    bodyGrad.addColorStop(0.55, PALETTE.planeCream);
    bodyGrad.addColorStop(1, '#d9c49a');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(0, -15 * u);
    ctx.bezierCurveTo(6.5 * u, -13 * u, 6 * u, 2 * u, 3.4 * u, 12 * u);
    ctx.lineTo(1.6 * u, 17 * u);
    ctx.lineTo(-1.6 * u, 17 * u);
    ctx.lineTo(-3.4 * u, 12 * u);
    ctx.bezierCurveTo(-6 * u, 2 * u, -6.5 * u, -13 * u, 0, -15 * u);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = PALETTE.planeRed;
    ctx.beginPath();
    ctx.ellipse(0, -12.6 * u, 5.6 * u, 3.4 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    // Canopy glass with a sky glint.
    const glass = ctx.createLinearGradient(0, -9 * u, 0, 2 * u);
    glass.addColorStop(0, '#bfe6f5');
    glass.addColorStop(1, '#3d7ea6');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.ellipse(0, -3.5 * u, 3.6 * u, 6.4 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(-1.4 * u, -6.4 * u, 1.1 * u, 2.6 * u, 0.25, 0, Math.PI * 2);
    ctx.fill();
    // Fixed gear legs and spats.
    ctx.strokeStyle = PALETTE.planeDark;
    ctx.lineWidth = 1.7 * u;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 4 * u, 6 * u);
      ctx.lineTo(side * 9 * u, 12.5 * u);
      ctx.stroke();
      ctx.fillStyle = PALETTE.planeRed;
      ctx.beginPath();
      ctx.ellipse(side * 9.4 * u, 13.4 * u, 2.1 * u, 3.1 * u, side * 0.18, 0, Math.PI * 2);
      ctx.fill();
    }
    // Propeller: translucent disc plus two blades at the model's angle.
    if (plane.fuel > 0 && !plane.grounded) {
      ctx.fillStyle = 'rgba(230,238,244,0.16)';
      ctx.beginPath();
      ctx.ellipse(0, -14.5 * u, 15 * u, 4.6 * u, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(0, -14.5 * u);
      ctx.rotate(Math.sin(plane.propAngle) * 0.5);
      ctx.fillStyle = 'rgba(38,49,61,0.55)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 15 * u, 1.15 * u, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#f2c14e';
    ctx.beginPath();
    ctx.arc(0, -14.5 * u, 1.7 * u, 0, Math.PI * 2);
    ctx.fill();
    void time;
    ctx.restore();
  }

  function gauge(cx, cy, r, label, fraction, valueText, danger) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#101c28';
    ctx.fill();
    ctx.strokeStyle = danger ? '#e5484d' : '#c9a86a';
    ctx.lineWidth = 2.4;
    ctx.shadowColor = danger ? '#e5484d' : 'rgba(255,214,140,0.8)';
    ctx.shadowBlur = 9;
    ctx.stroke();
    ctx.shadowBlur = 0;
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      ctx.strokeStyle = i >= 8 ? '#e5484d' : '#eaf6ff';
      ctx.lineWidth = i % 5 === 0 ? 2.2 : 1.1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78);
      ctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
      ctx.stroke();
    }
    const needle = Math.PI * 0.75 + Math.max(0, Math.min(1, fraction)) * Math.PI * 1.5;
    ctx.strokeStyle = '#ffb02e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(needle) * r * 0.8, cy + Math.sin(needle) * r * 0.8);
    ctx.stroke();
    ctx.fillStyle = '#eaf6ff';
    ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.font = `600 ${Math.max(9, r * 0.3)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, cy + r * 0.52);
    ctx.font = `700 ${Math.max(10, r * 0.38)}px system-ui, sans-serif`;
    ctx.fillStyle = '#ffd97a';
    ctx.fillText(valueText, cx, cy - r * 0.34);
    ctx.restore();
  }

  // Cockpit: windscreen frame, nose and prop ahead, lit instrument panel below.
  function drawCockpit(plane, input) {
    const horizonY = height * 0.46;
    // Nose cowling and spinner low in frame.
    ctx.fillStyle = PALETTE.planeRed;
    ctx.beginPath();
    ctx.moveTo(width * 0.36, height * 0.78);
    ctx.quadraticCurveTo(width * 0.5, height * 0.6, width * 0.64, height * 0.78);
    ctx.lineTo(width * 0.64, height * 0.84);
    ctx.lineTo(width * 0.36, height * 0.84);
    ctx.closePath(); ctx.fill();
    if (plane.fuel > 0 && !plane.grounded) {
      ctx.fillStyle = 'rgba(230,238,244,0.14)';
      ctx.beginPath();
      ctx.ellipse(width / 2, height * 0.66, width * 0.17, height * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Panel.
    const panelY = height * 0.76;
    const panelGrad = ctx.createLinearGradient(0, panelY, 0, height);
    panelGrad.addColorStop(0, '#2b3a48');
    panelGrad.addColorStop(1, '#141f2a');
    ctx.fillStyle = panelGrad;
    ctx.beginPath();
    ctx.moveTo(0, height);
    ctx.lineTo(0, panelY + height * 0.05);
    ctx.quadraticCurveTo(width / 2, panelY - height * 0.045, width, panelY + height * 0.05);
    ctx.lineTo(width, height);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#c9a86a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, panelY + height * 0.05);
    ctx.quadraticCurveTo(width / 2, panelY - height * 0.045, width, panelY + height * 0.05);
    ctx.stroke();
    // Windscreen pillars.
    ctx.strokeStyle = '#1c2836';
    ctx.lineWidth = Math.max(10, width * 0.014);
    ctx.beginPath();
    ctx.moveTo(width * 0.015, height * 0.8); ctx.lineTo(width * 0.14, 0);
    ctx.moveTo(width * 0.985, height * 0.8); ctx.lineTo(width * 0.86, 0);
    ctx.stroke();
    // Artificial horizon in the middle of the panel.
    const hx = width / 2;
    const hy = height * 0.885;
    const hr = Math.min(width, height) * 0.085;
    ctx.save();
    ctx.beginPath(); ctx.arc(hx, hy, hr, 0, Math.PI * 2); ctx.clip();
    ctx.translate(hx, hy);
    ctx.rotate(-plane.bank);
    ctx.fillStyle = '#4a90c4';
    ctx.fillRect(-hr * 1.4, -hr * 1.4 + plane.pitch * hr * 1.5, hr * 2.8, hr * 1.4);
    ctx.fillStyle = '#7a5a38';
    ctx.fillRect(-hr * 1.4, plane.pitch * hr * 1.5, hr * 2.8, hr * 1.4);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-hr * 1.4, plane.pitch * hr * 1.5);
    ctx.lineTo(hr * 1.4, plane.pitch * hr * 1.5);
    ctx.stroke();
    ctx.restore();
    ctx.beginPath(); ctx.arc(hx, hy, hr, 0, Math.PI * 2);
    ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.strokeStyle = '#ffb02e'; ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(hx - hr * 0.62, hy); ctx.lineTo(hx - hr * 0.2, hy); ctx.lineTo(hx, hy + hr * 0.14);
    ctx.lineTo(hx + hr * 0.2, hy); ctx.lineTo(hx + hr * 0.62, hy);
    ctx.stroke();
    const r = Math.min(width, height) * 0.072;
    const gy = height * 0.89;
    gauge(width * 0.16, gy, r, 'KNOTS', plane.speed / 90, String(Math.round(plane.speed * 1.94)), plane.stalled);
    gauge(width * 0.315, gy, r, 'ALT FT', plane.y / 950, String(Math.round(plane.y * 3.28)), false);
    gauge(width * 0.685, gy, r, 'FUEL', plane.fuel / 100, `${Math.round(plane.fuel)}%`, plane.fuel < 18);
    gauge(width * 0.84, gy, r, 'HULL', plane.hull / 100, `${Math.round(plane.hull)}%`, plane.hull < 35);
    // Yoke that leans with your inputs.
    const yokeX = width / 2 + (input ? input.bank * width * 0.02 : 0);
    const yokeY = height * 0.985 - (input ? input.pitch * height * 0.012 : 0);
    ctx.strokeStyle = '#0e151f';
    ctx.lineWidth = Math.max(7, width * 0.008);
    ctx.beginPath();
    ctx.moveTo(width / 2, height * 1.02);
    ctx.lineTo(yokeX, yokeY);
    ctx.stroke();
    ctx.save();
    ctx.translate(yokeX, yokeY);
    ctx.rotate(input ? input.bank * 0.5 : 0);
    ctx.strokeStyle = '#26313d';
    ctx.lineWidth = Math.max(8, width * 0.009);
    ctx.beginPath();
    ctx.moveTo(-width * 0.055, -height * 0.018);
    ctx.quadraticCurveTo(0, height * 0.02, width * 0.055, -height * 0.018);
    ctx.stroke();
    ctx.restore();
    void horizonY;
  }

  function drawObjectiveMarker(objective, plane) {
    if (!objective) return;
    const p = project(objective.target.x, objective.target.y, objective.target.z);
    const dist = Math.round(Math.hypot(objective.target.x - plane.x, objective.target.z - plane.z));
    ctx.save();
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    if (p && p.x > 30 && p.x < width - 30 && p.y > 30 && p.y < height - 30) {
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.PI / 4);
      ctx.strokeStyle = PALETTE.hudAccent;
      ctx.lineWidth = 2.6;
      ctx.strokeRect(-11, -11, 22, 22);
      ctx.rotate(-Math.PI / 4);
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = 5;
      ctx.fillText(`${dist} m`, 0, 34);
    }
    ctx.restore();
  }

  function draw(state) {
    const { plane, objective, parcels, particles, time, cameraMode, input } = state;
    setCamera(plane, cameraMode);
    drawSky(plane);
    drawTerrain(plane);
    drawRunway();
    for (const village of VILLAGES) drawVillage(village, plane);
    drawTrees(plane);
    drawThermals(time);
    if (objective && objective.kind === 'drop') drawDropTarget(objective.village, time);
    for (const ring of RINGS) {
      drawRing(ring, Boolean(objective && objective.kind === 'ring' && objective.ring === ring), time);
    }
    drawParcels(parcels);
    drawParticles(particles);
    drawClouds(plane);
    drawObjectiveMarker(objective, plane);
    if (cameraMode === 'cockpit') drawCockpit(plane, input);
    else drawPlaneChase(plane, time);
  }

  return {
    draw,
    get width() { return width; },
    get height() { return height; },
  };
}
