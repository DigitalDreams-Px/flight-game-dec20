// Heads-up display and screens: compass tape, altitude / speed / heading readouts,
// fuel and hull bars, the current leg with a bearing arrow, a valley minimap,
// toasts for deliveries, and the title, pause, debrief and game-over screens.

import { KEYS_HELP, PALETTE } from './config.js';
import { HOME_STRIP, RINGS, VILLAGES } from './world.js';
import { angleWrap } from './random.js';

function panel(ctx, x, y, w, h, radius = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = PALETTE.hudPanel;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,122,0.45)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function headingDegrees(plane) {
  let deg = Math.round((plane.heading * 180) / Math.PI) % 360;
  if (deg < 0) deg += 360;
  return deg;
}

function compassPoint(deg) {
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return points[Math.round(deg / 45) % 8];
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function drawCompass(ctx, width, plane) {
  const w = Math.min(460, width * 0.44);
  const x = width / 2 - w / 2;
  const y = 14;
  panel(ctx, x, y, w, 44, 10);
  const deg = headingDegrees(plane);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, 44, 10);
  ctx.clip();
  ctx.textAlign = 'center';
  // Ticks sit on absolute headings (every 15°) so cardinal labels always show.
  const firstTick = Math.ceil((deg - 60) / 15) * 15;
  for (let tick = firstTick; tick <= deg + 60; tick += 15) {
    const shown = ((tick % 360) + 360) % 360;
    const px = width / 2 + ((tick - deg) / 60) * (w / 2);
    const major = shown % 45 === 0;
    ctx.strokeStyle = major ? '#ffd97a' : 'rgba(234,246,255,0.55)';
    ctx.lineWidth = major ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(px, y + 30);
    ctx.lineTo(px, y + (major ? 18 : 24));
    ctx.stroke();
    if (major) {
      ctx.fillStyle = shown === 0 ? '#ffb02e' : '#eaf6ff';
      ctx.font = '800 16px system-ui, sans-serif';
      ctx.fillText(compassPoint(shown), px, y + 16);
    }
  }
  ctx.restore();
  ctx.fillStyle = '#ffb02e';
  ctx.beginPath();
  ctx.moveTo(width / 2 - 7, y + 44);
  ctx.lineTo(width / 2 + 7, y + 44);
  ctx.lineTo(width / 2, y + 34);
  ctx.closePath();
  ctx.fill();
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${String(deg).padStart(3, '0')}°`, width / 2, y + 62);
}

function bar(ctx, x, y, w, label, fraction, colour, danger) {
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#cfe6f5';
  ctx.fillText(label, x, y - 4);
  ctx.beginPath();
  ctx.roundRect(x, y, w, 11, 5);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(0, Math.min(1, fraction)) * w, 11, 5);
  ctx.fillStyle = danger ? '#e5484d' : colour;
  ctx.fill();
}

function drawMinimap(ctx, width, height, plane, objective) {
  const size = Math.min(168, width * 0.17);
  const x = width - size - 16;
  const y = height - size - 16;
  panel(ctx, x, y, size, size, 12);
  const toMap = (wx, wz) => ({
    x: x + ((wx + 2300) / 4600) * size,
    y: y + ((wz + 2300) / 4600) * size,
  });
  // Valley walls hinted as shaded edges, lake as a blue blob.
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, 12);
  ctx.clip();
  ctx.fillStyle = 'rgba(105,168,84,0.5)';
  ctx.fillRect(x + size * 0.3, y, size * 0.4, size);
  ctx.fillStyle = 'rgba(244,248,251,0.75)';
  ctx.fillRect(x, y, size * 0.16, size);
  ctx.fillRect(x + size * 0.84, y, size * 0.16, size);
  const lake = toMap(760, -520);
  ctx.fillStyle = '#2f7fa8';
  ctx.beginPath();
  ctx.ellipse(lake.x, lake.y, size * 0.09, size * 0.065, 0, 0, Math.PI * 2);
  ctx.fill();
  const strip = toMap(HOME_STRIP.x, HOME_STRIP.z);
  ctx.strokeStyle = '#f5f2e4';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(strip.x, strip.y - 8);
  ctx.lineTo(strip.x, strip.y + 8);
  ctx.stroke();
  ctx.font = '600 9px system-ui, sans-serif';
  ctx.textAlign = 'left';
  for (const village of VILLAGES) {
    const p = toMap(village.x, village.z);
    ctx.fillStyle = '#f6ead2';
    ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(234,246,255,0.85)';
    // Names flip to the left of their dot near the map's right edge.
    if (p.x > x + size * 0.72) {
      ctx.textAlign = 'right';
      ctx.fillText(village.name, p.x - 5, p.y + 3);
      ctx.textAlign = 'left';
    } else {
      ctx.fillText(village.name, p.x + 5, p.y + 3);
    }
  }
  ctx.strokeStyle = 'rgba(255,176,46,0.8)';
  ctx.lineWidth = 1.6;
  for (const ring of RINGS) {
    const p = toMap(ring.x, ring.z);
    ctx.beginPath(); ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2); ctx.stroke();
  }
  if (objective) {
    const p = toMap(objective.target.x, objective.target.z);
    ctx.strokeStyle = '#ffb02e';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, 8, 0, Math.PI * 2); ctx.stroke();
  }
  // The aircraft, as a heading arrow.
  const me = toMap(plane.x, plane.z);
  ctx.save();
  ctx.translate(me.x, me.y);
  ctx.rotate(plane.heading);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -8); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#eaf6ff';
  ctx.font = '800 12px system-ui, sans-serif';
  ctx.fillText('N ↑', x + 8, y + 16);
  ctx.restore();
}

export function drawHud(ctx, width, height, state) {
  const { plane, objective, legIndex, legCount, score, elapsed, toast, cameraMode } = state;
  drawCompass(ctx, width, plane);

  // Left cluster: speed, altitude, heading — big and lit.
  panel(ctx, 16, 16, 196, 128);
  ctx.textAlign = 'left';
  const rows = [
    ['SPEED', `${Math.round(plane.speed * 1.94)} kt`, plane.stalled],
    ['ALTITUDE', `${Math.round(plane.y * 3.28)} ft`, false],
    ['HEADING', `${String(headingDegrees(plane)).padStart(3, '0')}° ${compassPoint(headingDegrees(plane))}`, false],
    ['VERTICAL', `${plane.vy >= 0 ? '+' : ''}${Math.round(plane.vy * 197)} fpm`, false],
  ];
  rows.forEach(([label, value, danger], i) => {
    const y = 44 + i * 28;
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillStyle = '#9fc6de';
    ctx.fillText(label, 30, y);
    ctx.font = '800 18px system-ui, sans-serif';
    ctx.fillStyle = danger ? '#e5484d' : '#ffffff';
    ctx.fillText(value, 104, y + 1);
  });

  // Right cluster: score, clock, camera.
  panel(ctx, width - 212, 16, 196, 84);
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillStyle = '#9fc6de';
  ctx.fillText('SCORE', width - 198, 40);
  ctx.fillText('TIME', width - 198, 66);
  ctx.fillText('CAMERA', width - 198, 90);
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillStyle = '#ffd97a';
  ctx.fillText(String(score), width - 118, 41);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(formatTime(elapsed), width - 118, 67);
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillText(cameraMode === 'cockpit' ? 'Cockpit (C)' : 'Chase (C)', width - 118, 90);

  // Bottom-left: fuel, hull, throttle, parcels. In cockpit view the panel gauges
  // already show fuel and hull, so the clusters stand down and don't overlap them.
  if (cameraMode !== 'cockpit') {
    const panelH = 140;
    const top = height - panelH - 16;
    panel(ctx, 16, top, 216, panelH);
    bar(ctx, 30, top + 26, 188, 'FUEL', plane.fuel / 100, '#ffb02e', plane.fuel < 18);
    bar(ctx, 30, top + 60, 188, 'HULL', plane.hull / 100, '#69a854', plane.hull < 35);
    bar(ctx, 30, top + 94, 188, 'THROTTLE', plane.throttle, '#7db8dd', false);
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillStyle = '#cfe6f5';
    ctx.fillText(`PARCELS  ${'▣ '.repeat(Math.max(0, plane.parcels)).trim() || '— none left'}`, 30, top + 128);
    drawMinimap(ctx, width, height, plane, objective);
  }

  // Objective banner under the compass, with a bearing arrow.
  if (objective) {
    const w = Math.min(560, width * 0.56);
    const x = width / 2 - w / 2;
    panel(ctx, x, 84, w, 58);
    const dx = objective.target.x - plane.x;
    const dz = objective.target.z - plane.z;
    const dist = Math.round(Math.hypot(dx, dz));
    const bearing = Math.atan2(dx, -dz);
    const relative = angleWrap(bearing - plane.heading);
    ctx.save();
    ctx.translate(x + 34, 113);
    ctx.rotate(relative);
    ctx.fillStyle = '#ffb02e';
    ctx.beginPath();
    ctx.moveTo(0, -14); ctx.lineTo(9, 10); ctx.lineTo(0, 4); ctx.lineTo(-9, 10);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.textAlign = 'left';
    ctx.font = '800 17px system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`Leg ${legIndex + 1}/${legCount} — ${objective.title}`, x + 58, 108);
    ctx.font = '600 13.5px system-ui, sans-serif';
    ctx.fillStyle = '#cfe6f5';
    ctx.fillText(`${objective.briefing}  (${dist} m)`, x + 58, 130);
  }

  // Warnings, centre screen, impossible to miss.
  const warnings = [];
  if (plane.stalled) warnings.push(['STALL — nose down, add power!', '#e5484d']);
  else if (plane.fuel <= 0) warnings.push(['OUT OF FUEL — glide for the strip', '#e5484d']);
  else if (plane.fuel < 18) warnings.push(['Low fuel', '#ffb02e']);
  if (plane.inThermal) warnings.push(['Thermal lift ↑', '#7fc4dd']);
  warnings.forEach(([text, colour], i) => {
    ctx.font = '800 21px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = colour;
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = 6;
    ctx.fillText(text, width / 2, height * 0.3 + i * 30);
    ctx.shadowBlur = 0;
  });

  if (toast && toast.until > state.time) {
    ctx.font = '800 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = toast.colour || '#ffd97a';
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = 8;
    ctx.fillText(toast.text, width / 2, height * 0.22);
    ctx.shadowBlur = 0;
  }
}

function dimScreen(ctx, width, height, alpha = 0.45) {
  ctx.fillStyle = `rgba(7, 18, 30, ${alpha})`;
  ctx.fillRect(0, 0, width, height);
}

export function drawTitle(ctx, width, height, time) {
  dimScreen(ctx, width, height, 0.34);
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#ffd97a';
  ctx.font = `900 ${Math.min(76, width * 0.068)}px Georgia, serif`;
  ctx.fillText('SUMMIT POST', width / 2, height * 0.2);
  ctx.fillStyle = '#ffffff';
  ctx.font = `italic 600 ${Math.min(27, width * 0.026)}px Georgia, serif`;
  ctx.fillText('— the alpine mail run —', width / 2, height * 0.2 + 42);
  ctx.shadowBlur = 0;

  const w = Math.min(640, width * 0.72);
  const x = width / 2 - w / 2;
  const y = height * 0.34;
  panel(ctx, x, y, w, 252);
  ctx.font = '600 16.5px system-ui, sans-serif';
  ctx.fillStyle = '#eaf6ff';
  const lines = [
    'Eight legs up the valley and home again: thread the mail rings,',
    'drop parcels on the village greens, ride the thermals, mind',
    'your fuel and hull — then land her gently on the home strip.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, width / 2, y + 38 + i * 24));
  ctx.textAlign = 'left';
  KEYS_HELP.forEach(([key, what], i) => {
    const ly = y + 128 + i * 19;
    ctx.font = '800 13.5px system-ui, sans-serif';
    ctx.fillStyle = '#ffd97a';
    ctx.fillText(key, x + 92, ly);
    ctx.font = '600 13.5px system-ui, sans-serif';
    ctx.fillStyle = '#cfe6f5';
    ctx.fillText(what, x + 262, ly);
  });
  const pulse = 0.72 + Math.sin(time * 3.2) * 0.28;
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.textAlign = 'center';
  ctx.font = '900 25px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 10;
  ctx.fillText('Press ENTER or click to take off', width / 2, y + 252 + 52);
  ctx.restore();
}

export function drawPause(ctx, width, height) {
  dimScreen(ctx, width, height, 0.5);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.fillText('Paused', width / 2, height * 0.44);
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillStyle = '#cfe6f5';
  ctx.fillText('P or Esc to resume · the mail can wait a moment', width / 2, height * 0.44 + 38);
}

export function drawDebrief(ctx, width, height, result, time) {
  dimScreen(ctx, width, height, 0.42);
  const w = Math.min(560, width * 0.66);
  const x = width / 2 - w / 2;
  const y = height * 0.16;
  panel(ctx, x, y, w, 430);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd97a';
  ctx.font = '900 40px Georgia, serif';
  ctx.fillText(result.won ? 'Mail delivered!' : 'The run ends here', width / 2, y + 56);
  ctx.font = 'italic 600 17px Georgia, serif';
  ctx.fillStyle = '#cfe6f5';
  ctx.fillText(result.headline, width / 2, y + 86);
  // Grade stamp.
  ctx.save();
  ctx.translate(x + w - 84, y + 92);
  ctx.rotate(-0.16);
  ctx.strokeStyle = '#e5484d';
  ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.arc(0, 0, 44, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#e5484d';
  ctx.font = '900 52px Georgia, serif';
  ctx.fillText(result.grade, 0, 19);
  ctx.restore();
  ctx.textAlign = 'left';
  result.rows.forEach(([label, value], i) => {
    const ly = y + 136 + i * 31;
    ctx.font = '600 16px system-ui, sans-serif';
    ctx.fillStyle = '#cfe6f5';
    ctx.fillText(label, x + 52, ly);
    ctx.textAlign = 'right';
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(value, x + w - 52, ly);
    ctx.textAlign = 'left';
    ctx.strokeStyle = 'rgba(255,217,122,0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 52, ly + 9);
    ctx.lineTo(x + w - 52, ly + 9);
    ctx.stroke();
  });
  ctx.textAlign = 'center';
  ctx.font = '900 27px system-ui, sans-serif';
  ctx.fillStyle = '#ffd97a';
  ctx.fillText(`Final score  ${result.score}`, width / 2, y + 136 + result.rows.length * 31 + 16);
  const pulse = 0.72 + Math.sin(time * 3.2) * 0.28;
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('Press ENTER or click to fly the run again', width / 2, y + 430 + 44);
  ctx.restore();
}
