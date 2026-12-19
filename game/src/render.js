// Stormglass renderer: hand-rolled pseudo-3D on Canvas 2D.
// A flooded deco city at dusk, brass biplane, lit storm gates, rooftop
// strip. Chase and cockpit cameras share one projection.

import { GATES, RUNWAY, hash2 } from './world.js';
import { TOWERS, targetOf, headingDeg, knots, feet, wrapAngle } from './flight.js';

export const W = 1280;
export const H = 720;
const FOCAL = 640;

const INK = '#07161d';
const TEAL = '#0d2b36';
const AMBER = '#ffb84d';
const CYAN = '#5fe8ff';
const CORAL = '#ff6b57';
const CREAM = '#fff3d6';

// Camera basis from heading/pitch; project() maps world -> screen.
function makeCamera(s, mode) {
  const back = mode === 'cockpit' ? 0 : 34;
  const up = mode === 'cockpit' ? 2.2 : 10.5;
  const cam = {
    x: s.x - Math.sin(s.heading) * back,
    y: s.y - Math.cos(s.heading) * back,
    z: s.z + up,
  };
  const pitch = s.pitch * 0.72 - (mode === 'cockpit' ? 0.02 : 0.1);
  const f = [Math.sin(s.heading) * Math.cos(pitch),
             Math.cos(s.heading) * Math.cos(pitch), Math.sin(pitch)];
  const r = [Math.cos(s.heading), -Math.sin(s.heading), 0];
  const u = [r[1] * f[2] - r[2] * f[1],
             r[2] * f[0] - r[0] * f[2],
             r[0] * f[1] - r[1] * f[0]];
  const roll = -s.bank * 0.82;
  const cosR = Math.cos(roll), sinR = Math.sin(roll);
  return {
    pos: cam,
    project(x, y, z) {
      const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
      const cz = dx * f[0] + dy * f[1] + dz * f[2];
      if (cz < 3) return null;
      const cx = dx * r[0] + dy * r[1] + dz * r[2];
      const cy = dx * u[0] + dy * u[1] + dz * u[2];
      let sx = cx / cz * FOCAL;
      let sy = -cy / cz * FOCAL;
      const rx = sx * cosR - sy * sinR;
      const ry = sx * sinR + sy * cosR;
      return { x: W / 2 + rx, y: H * 0.52 + ry, depth: cz, scale: FOCAL / cz };
    },
  };
}

function poly(ctx, pts, fill, stroke) {
  if (pts.some((p) => !p)) return false;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
  return true;
}

function drawSky(ctx, s, flash, time) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#04121e');
  g.addColorStop(0.42, '#0a2e3d');
  g.addColorStop(0.62, '#7a4a2e');
  g.addColorStop(0.72, '#c97b3d');
  g.addColorStop(1, '#0a2531');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Dusk sun smear behind the storm, low over the runway heading.
  const sunX = W / 2 - Math.sin(wrapAngle(s.heading)) * 700;
  const sun = ctx.createRadialGradient(sunX, H * 0.66, 10, sunX, H * 0.66, 430);
  sun.addColorStop(0, 'rgba(255,190,90,0.85)');
  sun.addColorStop(0.25, 'rgba(255,140,60,0.35)');
  sun.addColorStop(1, 'rgba(255,120,50,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, W, H);

  // Storm cloud bands, drifting.
  ctx.fillStyle = 'rgba(6,24,34,0.55)';
  for (let i = 0; i < 7; i++) {
    const y = 26 + i * 34;
    const off = ((time * (6 + i * 2) + i * 260) % (W + 520)) - 260;
    ctx.beginPath();
    ctx.ellipse(off, y, 330, 26 + (i % 3) * 9, 0, 0, Math.PI * 2);
    ctx.ellipse(off + 300, y + 8, 260, 20, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (flash > 0.03) {
    ctx.fillStyle = `rgba(190,235,255,${flash * 0.34})`;
    ctx.fillRect(0, 0, W, H);
    // The bolt itself, jagged and bright.
    ctx.strokeStyle = `rgba(230,250,255,${Math.min(1, flash + 0.25)})`;
    ctx.lineWidth = 4;
    ctx.shadowColor = CYAN; ctx.shadowBlur = 22;
    ctx.beginPath();
    let bx = W * 0.72, by = 0;
    ctx.moveTo(bx, by);
    for (let i = 0; i < 9; i++) {
      bx += (hash2(i, 77) - 0.5) * 90;
      by += H * 0.075;
      ctx.lineTo(bx, by);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
  }
}

function drawWater(ctx, cam, s, time) {
  // Flooded streets: canal grid lines + neon reflection dashes.
  ctx.lineWidth = 2;
  for (let gx = -6; gx <= 6; gx++) {
    const x = gx * 150 + 75;
    const a = cam.project(x, s.y - 120, 0);
    const b = cam.project(x, s.y + 1900, 0);
    if (a && b) {
      ctx.strokeStyle = 'rgba(95,232,255,0.20)';
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
  for (let gy = Math.floor((s.y - 150) / 150); gy < (s.y + 1900) / 150; gy++) {
    const y = gy * 150;
    const a = cam.project(s.x - 950, y, 0);
    const b = cam.project(s.x + 950, y, 0);
    if (a && b) {
      ctx.strokeStyle = 'rgba(255,184,77,0.13)';
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
  // Reflection dashes shimmering on the flood.
  for (let i = 0; i < 130; i++) {
    const gx = Math.floor(s.x / 60) + (i % 13) - 6;
    const gy = Math.floor(s.y / 60) + Math.floor(i / 13) * 2;
    const n = hash2(gx * 3, gy * 5);
    if (n < 0.42) continue;
    const p = cam.project(gx * 60 + n * 34, gy * 60 + n * 40, 0.4);
    if (!p || p.y > H + 20) continue;
    const wdt = Math.max(2, p.scale * (10 + n * 16));
    ctx.fillStyle = n > 0.78 ? 'rgba(255,184,77,0.5)' : 'rgba(95,232,255,0.4)';
    ctx.fillRect(p.x - wdt / 2, p.y, wdt, Math.max(1.4, p.scale * 1.6));
  }
}

const FACE_SHADES = ['#123845', '#0d2c3a', '#16404e', '#0a2432'];

function drawTower(ctx, cam, t, s, time) {
  const hw = t.w / 2, hd = t.d / 2;
  const corners = [
    [t.x - hw, t.y - hd], [t.x + hw, t.y - hd],
    [t.x + hw, t.y + hd], [t.x - hw, t.y + hd],
  ];
  const base = corners.map(([x, y]) => cam.project(x, y, 0));
  const top = corners.map(([x, y]) => cam.project(x, y, t.h));
  if (top.every((p) => !p)) return;
  // Side faces facing the camera, then the roof.
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const mx = (corners[i][0] + corners[j][0]) / 2;
    const my = (corners[i][1] + corners[j][1]) / 2;
    const nx = mx - t.x, ny = my - t.y;
    if ((cam.pos.x - mx) * nx + (cam.pos.y - my) * ny <= 0) continue;
    const face = [base[i], base[j], top[j], top[i]];
    if (!poly(ctx, face, FACE_SHADES[(t.seed + i) % 4])) continue;
    drawWindows(ctx, cam, t, corners[i], corners[j], i, time);
  }
  poly(ctx, top, t.runwayHost ? '#1a2e33' : '#1d4a57', 'rgba(95,232,255,0.25)');
  if (t.crown && top.every(Boolean)) {
    // Stepped deco crown + spire, the skyline's signature.
    const inset = corners.map(([x, y]) => [
      t.x + (x - t.x) * 0.55, t.y + (y - t.y) * 0.55]);
    const crownTop = inset.map(([x, y]) => cam.project(x, y, t.h + 15));
    const crownBase = inset.map(([x, y]) => cam.project(x, y, t.h));
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      poly(ctx, [crownBase[i], crownBase[j], crownTop[j], crownTop[i]], '#0f3542');
    }
    poly(ctx, crownTop, '#25606f');
    const spireBase = cam.project(t.x, t.y, t.h + 15);
    const spireTip = cam.project(t.x, t.y, t.h + 34);
    if (spireBase && spireTip) {
      ctx.strokeStyle = '#2b6a7a'; ctx.lineWidth = Math.max(1, spireBase.scale * 2);
      ctx.beginPath(); ctx.moveTo(spireBase.x, spireBase.y);
      ctx.lineTo(spireTip.x, spireTip.y); ctx.stroke();
      if (t.beacon && Math.sin(time * 2.4 + t.seed) > 0.2) {
        ctx.fillStyle = CORAL;
        ctx.shadowColor = CORAL; ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(spireTip.x, spireTip.y, Math.max(2, spireTip.scale * 2.4), 0, Math.PI * 2);
        ctx.fill(); ctx.shadowBlur = 0;
      }
    }
  }
}

function drawWindows(ctx, cam, t, c0, c1, faceIdx, time) {
  const mid = cam.project((c0[0] + c1[0]) / 2, (c0[1] + c1[1]) / 2, t.h / 2);
  if (!mid || mid.depth > 1150) return;
  const cols = 7, rows = Math.max(4, Math.floor(t.h / 11));
  for (let rI = 0; rI < rows; rI++) {
    for (let cI = 0; cI < cols; cI++) {
      const n = hash2(t.seed * 7 + faceIdx * 101 + cI * 13, rI * 29);
      if (n < 0.46) continue;
      const fx = (cI + 0.5) / cols;
      const wx = c0[0] + (c1[0] - c0[0]) * fx;
      const wy = c0[1] + (c1[1] - c0[1]) * fx;
      const wz = 8 + (rI + 0.5) * (t.h - 14) / rows;
      const p = cam.project(wx, wy, wz);
      if (!p) continue;
      const wdt = Math.min(11, Math.max(1.4, p.scale * 3.6));
      const hgt = Math.min(15, Math.max(2, p.scale * 5));
      ctx.fillStyle = n > 0.86 ? 'rgba(95,232,255,0.92)'
        : n > 0.62 ? 'rgba(255,184,77,0.95)' : 'rgba(255,224,160,0.8)';
      ctx.fillRect(p.x - wdt / 2, p.y - hgt / 2, wdt, hgt);
    }
  }
}

function drawGate(ctx, cam, gate, idx, state, time) {
  const done = idx < state.gate;
  const isNext = idx === state.gate;
  if (done) return;
  const pulse = isNext ? 1 + Math.sin(time * 5) * 0.05 : 1;
  const pts = [];
  for (let i = 0; i <= 36; i++) {
    const a = i / 36 * Math.PI * 2;
    pts.push(cam.project(gate.x + Math.cos(a) * gate.r * pulse,
      gate.y, gate.z + Math.sin(a) * gate.r * pulse));
  }
  if (pts.some((p) => !p)) return;
  // Light pillar down to the flood so the gate reads from far off.
  const foot = cam.project(gate.x, gate.y, 0);
  const hub = cam.project(gate.x, gate.y, gate.z);
  if (foot && hub && isNext) {
    const grad = ctx.createLinearGradient(0, hub.y, 0, foot.y);
    grad.addColorStop(0, 'rgba(95,232,255,0.30)');
    grad.addColorStop(1, 'rgba(95,232,255,0)');
    ctx.fillStyle = grad;
    const wdt = Math.max(3, hub.scale * 7);
    ctx.fillRect(hub.x - wdt / 2, hub.y, wdt, foot.y - hub.y);
  }
  ctx.lineJoin = 'round';
  for (const [width, color] of isNext
    ? [[13, 'rgba(95,232,255,0.30)'], [6, AMBER], [2.4, CREAM]]
    : [[5, 'rgba(95,232,255,0.35)'], [2, 'rgba(255,243,214,0.55)']]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.2, width * (hub ? hub.scale : 1) * 0.9);
    if (isNext) { ctx.shadowColor = AMBER; ctx.shadowBlur = 16; }
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.shadowBlur = 0;
  }
  if (hub && hub.depth < 1500) {
    ctx.fillStyle = isNext ? CREAM : 'rgba(255,243,214,0.6)';
    ctx.font = `700 ${Math.max(13, hub.scale * 17)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillText(String(idx + 1), hub.x, hub.y - gate.r * hub.scale - 12);
  }
}

function drawRunway(ctx, cam, state, time) {
  const hw = RUNWAY.halfWidth, z = RUNWAY.roofZ + 0.4;
  const strip = [
    cam.project(RUNWAY.x - hw, RUNWAY.y0, z),
    cam.project(RUNWAY.x + hw, RUNWAY.y0, z),
    cam.project(RUNWAY.x + hw, RUNWAY.y1, z),
    cam.project(RUNWAY.x - hw, RUNWAY.y1, z),
  ];
  const lit = state.gate >= GATES.length;
  poly(ctx, strip, lit ? '#23343a' : '#18282e', 'rgba(255,243,214,0.35)');
  // Threshold bars + centreline dashes.
  for (let i = -2; i <= 2; i++) {
    const a = cam.project(RUNWAY.x + i * 12 - 3, RUNWAY.y0 + 8, z);
    const b = cam.project(RUNWAY.x + i * 12 + 3, RUNWAY.y0 + 44, z);
    if (a && b) {
      ctx.strokeStyle = 'rgba(255,243,214,0.9)';
      ctx.lineWidth = Math.max(1.5, a.scale * 5);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
  for (let y = RUNWAY.y0 + 80; y < RUNWAY.y1 - 30; y += 56) {
    const a = cam.project(RUNWAY.x, y, z);
    const b = cam.project(RUNWAY.x, y + 30, z);
    if (a && b) {
      ctx.strokeStyle = 'rgba(255,243,214,0.85)';
      ctx.lineWidth = Math.max(1.2, a.scale * 3.4);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
  // Edge + approach lights, chasing toward the strip when it is live.
  for (let y = RUNWAY.y0 - 190; y <= RUNWAY.y1; y += 38) {
    for (const side of [-1, 1]) {
      const p = cam.project(RUNWAY.x + side * (hw + 3), y, z + 1);
      if (!p) continue;
      const chase = lit && Math.sin(time * 7 - y * 0.045) > 0.1;
      ctx.fillStyle = y < RUNWAY.y0 ? CYAN : chase ? '#ffffff' : AMBER;
      ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = lit ? 13 : 5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.min(6, Math.max(1.8, p.scale * 2.2)), 0, Math.PI * 2);
      ctx.fill(); ctx.shadowBlur = 0;
    }
  }
}

// The brass biplane, drawn large in chase view: two wings, struts,
// pontoons, spinning prop, lit cockpit, nav lights.
function drawPlane(ctx, s, time) {
  const cx = W / 2, cy = H * 0.635 - s.pitch * 130;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(0.9, 0.9);
  ctx.rotate(s.bank * 0.88);
  const bob = Math.sin(time * 9) * 2.2;
  ctx.translate(0, bob);

  // Pontoons.
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#8a5a24';
    ctx.beginPath();
    ctx.ellipse(side * 74, 88, 17, 52, side * 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,150,0.7)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = '#5e3d16'; ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(side * 44, 34); ctx.lineTo(side * 70, 66);
    ctx.moveTo(side * 96, 30); ctx.lineTo(side * 80, 64);
    ctx.stroke();
  }
  // Lower wing, then fuselage, then upper wing on cabane struts.
  wing(ctx, 0, 42, 470, 34, '#a86f2c', '#d99a44');
  const body = ctx.createLinearGradient(-46, 0, 46, 0);
  body.addColorStop(0, '#7c4f1c'); body.addColorStop(0.5, '#e0a54e');
  body.addColorStop(1, '#7c4f1c');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 6, 47, 96, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,226,170,0.85)'; ctx.lineWidth = 2.5; ctx.stroke();
  // Rivet bands + tail feathers.
  ctx.strokeStyle = 'rgba(90,55,16,0.65)'; ctx.lineWidth = 3;
  for (const y of [-38, 6, 48]) {
    ctx.beginPath(); ctx.ellipse(0, y, 45 - Math.abs(y) * 0.22, 11, 0, 0, Math.PI); ctx.stroke();
  }
  wing(ctx, 0, 104, 196, 24, '#96621f', '#c98c38');
  ctx.fillStyle = '#b57e32';
  ctx.beginPath();
  ctx.moveTo(-6, 66); ctx.lineTo(0, 128); ctx.lineTo(8, 66); ctx.closePath(); ctx.fill();
  // Cockpit glass with the pilot's silhouette, warmly lit.
  const glass = ctx.createRadialGradient(-8, -34, 4, 0, -26, 42);
  glass.addColorStop(0, 'rgba(190,245,255,0.95)');
  glass.addColorStop(0.55, 'rgba(70,150,175,0.9)');
  glass.addColorStop(1, 'rgba(20,60,80,0.95)');
  ctx.fillStyle = glass;
  ctx.beginPath(); ctx.ellipse(0, -26, 27, 40, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = AMBER; ctx.lineWidth = 3.5; ctx.stroke();
  ctx.fillStyle = 'rgba(24,18,10,0.9)';
  ctx.beginPath(); ctx.arc(0, -34, 11, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(-13, -26, 26, 24);
  // Upper wing + struts + roundels.
  ctx.strokeStyle = '#5e3d16'; ctx.lineWidth = 6;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 30, -6); ctx.lineTo(side * 118, -64);
    ctx.moveTo(side * 150, 34); ctx.lineTo(side * 196, -58);
    ctx.stroke();
  }
  wing(ctx, 0, -76, 560, 38, '#b57e32', '#eda94f');
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#0e3a47';
    ctx.beginPath(); ctx.arc(side * 218, -76, 24, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = AMBER; ctx.lineWidth = 4; ctx.stroke();
    ctx.fillStyle = CYAN;
    ctx.beginPath(); ctx.arc(side * 218, -76, 8, 0, Math.PI * 2); ctx.fill();
  }
  // Propeller blur at the nose, exhaust glow, nav lights.
  ctx.fillStyle = 'rgba(240,248,255,0.16)';
  ctx.beginPath(); ctx.ellipse(0, -104, 118, 17, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,243,214,0.4)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#3a2a12';
  ctx.beginPath(); ctx.arc(0, -102, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = AMBER; ctx.shadowColor = AMBER; ctx.shadowBlur = 16;
  ctx.beginPath(); ctx.arc(0, -102, 5.5, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  for (const [x, color] of [[-282, CORAL], [282, '#6bff8f']]) {
    ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 15;
    ctx.beginPath(); ctx.arc(x, -76, 6, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.restore();
}

function wing(ctx, cx, cy, span, chord, dark, light) {
  const g = ctx.createLinearGradient(cx, cy - chord / 2, cx, cy + chord / 2);
  g.addColorStop(0, light); g.addColorStop(0.55, dark); g.addColorStop(1, '#5e3d16');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(cx - span / 2, cy + chord * 0.28);
  ctx.quadraticCurveTo(cx - span / 2, cy - chord / 2, cx - span / 2 + 42, cy - chord / 2);
  ctx.lineTo(cx + span / 2 - 42, cy - chord / 2);
  ctx.quadraticCurveTo(cx + span / 2, cy - chord / 2, cx + span / 2, cy + chord * 0.28);
  ctx.quadraticCurveTo(cx, cy + chord * 0.72, cx - span / 2, cy + chord * 0.28);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,226,170,0.8)'; ctx.lineWidth = 2.4; ctx.stroke();
  // Rib stitching.
  ctx.strokeStyle = 'rgba(70,42,12,0.5)'; ctx.lineWidth = 2;
  for (let x = -span / 2 + 46; x < span / 2 - 20; x += 46) {
    ctx.beginPath();
    ctx.moveTo(cx + x, cy - chord / 2 + 3);
    ctx.lineTo(cx + x, cy + chord * 0.4);
    ctx.stroke();
  }
}

function gauge(ctx, cx, cy, r, label, value, frac, color) {
  ctx.fillStyle = '#12262e';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = AMBER; ctx.lineWidth = 4; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,243,214,0.75)'; ctx.lineWidth = 2;
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 9), cy + Math.sin(a) * (r - 9));
    ctx.lineTo(cx + Math.cos(a) * (r - 19), cy + Math.sin(a) * (r - 19));
    ctx.stroke();
  }
  const na = Math.PI * 0.75 + Math.max(0, Math.min(1, frac)) * Math.PI * 1.5;
  ctx.strokeStyle = color; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.shadowColor = color; ctx.shadowBlur = 8;
  ctx.beginPath(); ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(na) * (r - 16), cy + Math.sin(na) * (r - 16));
  ctx.stroke(); ctx.shadowBlur = 0;
  ctx.fillStyle = AMBER;
  ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = CREAM; ctx.textAlign = 'center';
  ctx.font = '700 15px Georgia, serif';
  ctx.fillText(label, cx, cy + r * 0.52);
  ctx.font = '700 25px "Courier New", monospace';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(value, cx, cy + r * 0.52 + 27);
}

function drawCockpit(ctx, s, time) {
  // Windshield frame + wiper + rain beads.
  ctx.strokeStyle = '#3d2c12'; ctx.lineWidth = 26;
  ctx.beginPath(); ctx.moveTo(70, H); ctx.lineTo(215, 60); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W - 70, H); ctx.lineTo(W - 215, 60); ctx.stroke();
  ctx.lineWidth = 20;
  ctx.beginPath(); ctx.moveTo(190, 52); ctx.lineTo(W - 190, 52); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,184,77,0.55)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(215, 60); ctx.lineTo(70, H); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W - 215, 60); ctx.lineTo(W - 70, H); ctx.stroke();
  const wipe = Math.sin(time * 2.6) * 0.85;
  ctx.strokeStyle = 'rgba(10,20,26,0.75)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 190, H * 0.80);
  ctx.lineTo(W / 2 - 190 + Math.sin(wipe) * 250, H * 0.80 - Math.cos(wipe) * 250);
  ctx.stroke();
  for (let i = 0; i < 46; i++) {
    const n = hash2(i * 17, Math.floor(time * 2) + i);
    const x = 190 + hash2(i, 5) * (W - 380);
    const y = 80 + ((hash2(i, 9) * H + time * (60 + n * 90)) % (H * 0.62));
    ctx.fillStyle = 'rgba(190,240,255,0.5)';
    ctx.beginPath(); ctx.ellipse(x, y, 2.2, 4.6, 0.3, 0, Math.PI * 2); ctx.fill();
  }
  // Nose + prop arc ahead of the panel.
  ctx.fillStyle = 'rgba(240,248,255,0.13)';
  ctx.beginPath(); ctx.ellipse(W / 2, H * 0.66, 215, 30, 0, 0, Math.PI * 2); ctx.fill();
  const nose = ctx.createLinearGradient(W / 2 - 70, 0, W / 2 + 70, 0);
  nose.addColorStop(0, '#7c4f1c'); nose.addColorStop(0.5, '#e0a54e'); nose.addColorStop(1, '#7c4f1c');
  ctx.fillStyle = nose;
  ctx.beginPath(); ctx.ellipse(W / 2, H * 0.78, 74, 92, 0, 0, Math.PI * 2); ctx.fill();
  // Brass instrument panel.
  const panel = ctx.createLinearGradient(0, H * 0.74, 0, H);
  panel.addColorStop(0, '#4a3414'); panel.addColorStop(0.16, '#2c1f0d'); panel.addColorStop(1, '#171006');
  ctx.fillStyle = panel;
  ctx.beginPath();
  ctx.moveTo(0, H); ctx.lineTo(0, H * 0.86);
  ctx.quadraticCurveTo(W / 2, H * 0.70, W, H * 0.86);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = AMBER; ctx.lineWidth = 3.5; ctx.stroke();
  gauge(ctx, W / 2 - 330, H * 0.878, 74, 'ALT · FT', String(feet(s)), s.z / 300, CYAN);
  gauge(ctx, W / 2, H * 0.868, 82, 'SPEED · KT', String(knots(s)), knots(s) / 190, AMBER);
  gauge(ctx, W / 2 + 330, H * 0.878, 74, 'HEADING', String(headingDeg(s)).padStart(3, '0') + '°',
    headingDeg(s) / 360, CORAL);
  // Charge + hull lamps either side.
  lamp(ctx, 128, H * 0.90, 'CHARGE', s.charge / 100, CYAN);
  lamp(ctx, W - 128, H * 0.90, 'HULL', s.hull / 100, s.hull > 35 ? '#6bff8f' : CORAL);
}

function lamp(ctx, cx, cy, label, frac, color) {
  ctx.fillStyle = CREAM; ctx.textAlign = 'center';
  ctx.font = '700 15px Georgia, serif';
  ctx.fillText(label, cx, cy - 26);
  ctx.fillStyle = 'rgba(255,243,214,0.18)';
  ctx.fillRect(cx - 62, cy - 14, 124, 17);
  ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 10;
  ctx.fillRect(cx - 62, cy - 14, 124 * Math.max(0, Math.min(1, frac)), 17);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = AMBER; ctx.lineWidth = 2;
  ctx.strokeRect(cx - 62, cy - 14, 124, 17);
}

function drawRain(ctx, s, time) {
  ctx.strokeStyle = 'rgba(190,240,255,0.34)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  const slant = 9 + s.bank * 26;
  for (let i = 0; i < 150; i++) {
    const n = hash2(i * 31, 7);
    const x = (n * W + time * 130) % W;
    const y = (hash2(i, 13) * H + time * (620 + n * 420)) % H;
    ctx.moveTo(x, y);
    ctx.lineTo(x - slant, y + 24 + n * 18);
  }
  ctx.stroke();
}

function hudBox(ctx, x, y, label, value, color) {
  ctx.fillStyle = 'rgba(4,20,28,0.72)';
  ctx.fillRect(x, y, 196, 86);
  ctx.strokeStyle = 'rgba(255,184,77,0.8)'; ctx.lineWidth = 2;
  ctx.strokeRect(x, y, 196, 86);
  ctx.textAlign = 'left';
  ctx.fillStyle = AMBER;
  ctx.font = '700 17px Georgia, serif';
  ctx.fillText(label, x + 14, y + 27);
  ctx.fillStyle = color;
  ctx.font = '700 44px "Courier New", monospace';
  ctx.fillText(value, x + 12, y + 72);
}

function drawHud(ctx, s, time) {
  hudBox(ctx, 22, 20, 'ALTITUDE · FT', String(feet(s)), '#ffffff');
  hudBox(ctx, 22, 118, 'SPEED · KT', String(knots(s)), CYAN);
  hudBox(ctx, 22, 216, 'HEADING', String(headingDeg(s)).padStart(3, '0') + '°', AMBER);

  // Mission panel, top right: gates, charge, hull, clock, score.
  const px = W - 318;
  ctx.fillStyle = 'rgba(4,20,28,0.72)';
  ctx.fillRect(px, 20, 296, 196);
  ctx.strokeStyle = 'rgba(255,184,77,0.8)'; ctx.lineWidth = 2;
  ctx.strokeRect(px, 20, 296, 196);
  ctx.textAlign = 'left';
  ctx.fillStyle = CREAM;
  ctx.font = '700 21px Georgia, serif';
  ctx.fillText(s.gate >= GATES.length ? 'LAND ON THE ROOF' : `STORM GATE ${s.gate + 1} / ${GATES.length}`, px + 16, 52);
  for (let i = 0; i < GATES.length; i++) {
    ctx.beginPath();
    ctx.arc(px + 26 + i * 33, 82, 11, 0, Math.PI * 2);
    ctx.fillStyle = i < s.gate ? CYAN : i === s.gate ? AMBER : 'rgba(255,243,214,0.22)';
    if (i === s.gate) { ctx.shadowColor = AMBER; ctx.shadowBlur = 12; }
    ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = INK; ctx.textAlign = 'center';
    ctx.font = '700 13px Georgia, serif';
    ctx.fillText(String(i + 1), px + 26 + i * 33, 87);
    ctx.textAlign = 'left';
  }
  bar(ctx, px + 16, 104, 264, 'CHARGE', s.charge, CYAN);
  bar(ctx, px + 16, 140, 264, 'HULL', s.hull, s.hull > 35 ? '#6bff8f' : CORAL);
  const left = Math.max(0, 210 - s.time);
  ctx.fillStyle = left < 35 ? CORAL : CREAM;
  ctx.font = '700 24px "Courier New", monospace';
  ctx.fillText(`${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`, px + 16, 202);
  ctx.textAlign = 'right';
  ctx.fillStyle = AMBER;
  ctx.fillText(String(s.score).padStart(5, '0'), px + 280, 202);
  ctx.textAlign = 'left';

  // Guidance arrow + range to the next gate / strip.
  const t = targetOf(s);
  const bearing = Math.atan2(t.x - s.x, t.y - s.y);
  const rel = wrapAngle(bearing - s.heading);
  const dist = Math.round(Math.hypot(t.x - s.x, t.y - s.y));
  ctx.save();
  ctx.translate(W / 2, 84);
  ctx.rotate(rel);
  ctx.fillStyle = AMBER; ctx.shadowColor = AMBER; ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.moveTo(0, -30); ctx.lineTo(15, 14); ctx.lineTo(0, 4); ctx.lineTo(-15, 14);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
  ctx.font = '700 23px "Courier New", monospace';
  ctx.fillText(dist + ' m', W / 2, 142);
  ctx.font = '700 15px Georgia, serif';
  ctx.fillStyle = CREAM;
  ctx.fillText(s.gate >= GATES.length ? 'ROOFTOP STRIP' : 'NEXT GATE', W / 2, 164);

  if (s.speed < 26 && s.phase === 'flying') {
    ctx.fillStyle = CORAL;
    ctx.font = '700 34px Georgia, serif';
    if (Math.sin(time * 8) > -0.2) ctx.fillText('STALL — NOSE DOWN, ADD POWER', W / 2, 272);
  }
  if (s.message && s.time < s.messageUntil) {
    ctx.fillStyle = 'rgba(4,20,28,0.78)';
    const wdt = 660;
    ctx.fillRect(W / 2 - wdt / 2, 182, wdt, 52);
    ctx.strokeStyle = AMBER; ctx.lineWidth = 2;
    ctx.strokeRect(W / 2 - wdt / 2, 182, wdt, 52);
    ctx.fillStyle = CREAM;
    ctx.font = '700 24px Georgia, serif';
    ctx.fillText(s.message, W / 2, 216);
  }
  // Throttle quadrant, bottom left.
  ctx.fillStyle = CREAM; ctx.textAlign = 'left';
  ctx.font = '700 15px Georgia, serif';
  ctx.fillText('THROTTLE  W/S', 22, H - 58);
  ctx.fillStyle = 'rgba(255,243,214,0.2)';
  ctx.fillRect(22, H - 48, 196, 16);
  ctx.fillStyle = AMBER;
  ctx.fillRect(22, H - 48, 196 * s.throttle, 16);
  ctx.strokeStyle = 'rgba(255,184,77,0.8)';
  ctx.strokeRect(22, H - 48, 196, 16);
}

function bar(ctx, x, y, wdt, label, pct, color) {
  ctx.fillStyle = CREAM;
  ctx.font = '700 15px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y + 4);
  ctx.textAlign = 'right';
  ctx.fillText(Math.round(pct) + '%', x + wdt, y + 4);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,243,214,0.18)';
  ctx.fillRect(x, y + 10, wdt, 13);
  ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 8;
  ctx.fillRect(x, y + 10, wdt * Math.max(0, Math.min(1, pct / 100)), 13);
  ctx.shadowBlur = 0;
}

export function drawScene(ctx, s, opts = {}) {
  const time = opts.time ?? s.time;
  const mode = opts.camera ?? 'chase';
  const cam = makeCamera(s, mode);
  drawSky(ctx, s, opts.flash ?? 0, time);
  drawWater(ctx, cam, s, time);

  // Painter's order: far towers first, gates and strip in depth order.
  const sorted = [...TOWERS].sort((a, b) =>
    Math.hypot(b.x - s.x, b.y - s.y) - Math.hypot(a.x - s.x, a.y - s.y));
  for (const t of sorted) {
    if (Math.hypot(t.x - s.x, t.y - s.y) > 2100) continue;
    const ahead = (t.x - s.x) * Math.sin(s.heading) + (t.y - s.y) * Math.cos(s.heading);
    if (ahead < -260) continue;
    drawTower(ctx, cam, t, s, time);
  }
  drawRunway(ctx, cam, s, time);
  for (let i = Math.min(GATES.length - 1, s.gate + 1); i >= s.gate; i--) drawGate(ctx, cam, GATES[i], i, s, time);

  if (mode === 'cockpit') drawCockpit(ctx, s, time);
  else drawPlane(ctx, s, time);
  drawRain(ctx, s, time);
  if (opts.hud !== false) drawHud(ctx, s, time);
  if (s.shake > 0.02) {
    ctx.fillStyle = `rgba(255,90,60,${s.shake * 0.10})`;
    ctx.fillRect(0, 0, W, H);
  }
}

export function drawTitle(ctx, s, time, flash) {
  drawScene(ctx, s, { time, flash, camera: 'chase', hud: false });
  const shade = ctx.createLinearGradient(0, 0, 0, H);
  shade.addColorStop(0, 'rgba(3,14,22,0.62)');
  shade.addColorStop(0.45, 'rgba(3,14,22,0.12)');
  shade.addColorStop(1, 'rgba(3,14,22,0.55)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = AMBER;
  ctx.font = '700 24px Georgia, serif';
  ctx.fillText('· THE FLOODED CITY · DUSK · ONE STORM ·', W / 2, 74);
  ctx.shadowColor = 'rgba(255,150,50,0.8)'; ctx.shadowBlur = 30;
  ctx.fillStyle = CREAM;
  ctx.font = '700 118px Georgia, "Times New Roman", serif';
  ctx.fillText('STORMGLASS', W / 2, 188);
  ctx.shadowBlur = 0;
  ctx.fillStyle = CYAN;
  ctx.font = 'italic 700 29px Georgia, serif';
  ctx.fillText('Thread eight lightning gates. Land on the roof. Beat the dark.', W / 2, 234);
  // Controls card.
  ctx.fillStyle = 'rgba(4,20,28,0.82)';
  ctx.fillRect(W / 2 - 430, H - 168, 860, 132);
  ctx.strokeStyle = AMBER; ctx.lineWidth = 2.5;
  ctx.strokeRect(W / 2 - 430, H - 168, 860, 132);
  ctx.fillStyle = CREAM;
  ctx.font = '700 24px Georgia, serif';
  ctx.fillText('W / S throttle · Arrows or mouse to fly · A / D rudder · Space brake', W / 2, H - 122);
  ctx.fillText('C cockpit · P pause · M mute · R restart', W / 2, H - 86);
  ctx.fillStyle = AMBER;
  ctx.font = '700 31px Georgia, serif';
  if (Math.sin(time * 3.4) > -0.35) ctx.fillText('PRESS ENTER OR CLICK TO FLY', W / 2, H - 48);
}

export function drawEnd(ctx, s, time, flash, camera) {
  drawScene(ctx, s, { time, flash, camera, hud: false });
  ctx.fillStyle = 'rgba(3,14,22,0.30)';
  ctx.fillRect(0, 0, W, H);
  const won = s.phase === 'landed';
  ctx.textAlign = 'center';
  ctx.shadowColor = won ? 'rgba(95,232,255,0.9)' : 'rgba(255,90,60,0.9)';
  ctx.shadowBlur = 28;
  ctx.fillStyle = won ? CREAM : '#ffd9cf';
  ctx.font = '700 96px Georgia, serif';
  ctx.fillText(won ? 'LANDED' : s.phase === 'timeout' ? 'DARKNESS' : 'DOWN', W / 2, 168);
  ctx.shadowBlur = 0;
  ctx.fillStyle = CYAN;
  ctx.font = 'italic 700 30px Georgia, serif';
  ctx.fillText(won ? 'Full charge delivered. The city lights hold.'
    : s.message || 'The storm keeps the city tonight.', W / 2, 218);
  ctx.fillStyle = 'rgba(4,20,28,0.80)';
  ctx.fillRect(W / 2 - 330, 438, 660, 196);
  ctx.strokeStyle = AMBER; ctx.lineWidth = 2.5;
  ctx.strokeRect(W / 2 - 330, 438, 660, 196);
  ctx.fillStyle = CREAM;
  ctx.font = '700 27px Georgia, serif';
  const rows = [
    ['STORM GATES', `${s.gate} / ${GATES.length}`],
    ['CHARGE', Math.round(s.charge) + '%'],
    ['HULL', Math.max(0, Math.round(s.hull)) + '%'],
    ['TIME', `${Math.floor(s.time / 60)}:${String(Math.floor(s.time % 60)).padStart(2, '0')}`],
    ['SCORE', String(s.score)],
  ];
  rows.forEach(([k, v], i) => {
    ctx.textAlign = 'left'; ctx.fillStyle = AMBER;
    ctx.fillText(k, W / 2 - 280, 478 + i * 36);
    ctx.textAlign = 'right'; ctx.fillStyle = '#ffffff';
    ctx.font = '700 29px "Courier New", monospace';
    ctx.fillText(v, W / 2 + 280, 478 + i * 36);
    ctx.font = '700 27px Georgia, serif';
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = AMBER;
  ctx.font = '700 30px Georgia, serif';
  ctx.fillText('PRESS R OR CLICK TO FLY AGAIN', W / 2, 682);
}
