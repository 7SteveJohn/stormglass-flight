// Stormglass flight model: arcade-true biplane physics, mission rules.
// Pure state stepping — the renderer only reads, the tests only step.

import { GATES, RUNWAY, START, buildCity, gateCrossed, overRunway, towerAt } from './world.js';

export const TOWERS = buildCity();
export const TIME_LIMIT = 210; // seconds of storm light left
export const GATE_CHARGE = 14; // storm charge per gate, percent
export const WIN_CHARGE = 100;

export function newFlight() {
  return {
    phase: 'title', // title | flying | landed | crashed | timeout
    x: START.x, y: START.y, z: START.z,
    heading: START.heading, // radians, 0 = north, + = east of north
    pitch: 0, // radians, + = nose up
    bank: 0, // radians, + = banked right
    speed: START.speed, // m/s, shown as knots on the HUD
    throttle: 0.62,
    vspeed: 0,
    gate: 0, // next gate index; GATES.length means "land now"
    charge: 0,
    hull: 100,
    score: 0,
    time: 0,
    message: '',
    messageUntil: 0,
    lastEvent: '',
    gust: 0,
    shake: 0,
    landedAt: 0,
  };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// input: { pitch:-1..1 (pull up +), roll:-1..1, yaw:-1..1,
//          throttleDelta:-1..1, brake:bool }
export function stepFlight(s, input, dt) {
  if (s.phase !== 'flying') return s;
  dt = Math.min(dt, 0.05);
  s.time += dt;
  s.shake = Math.max(0, s.shake - dt * 2.2);

  // Throttle and speed: the engine pulls toward a throttle-set speed,
  // climbing bleeds it, diving feeds it, the brake dumps it.
  s.throttle = clamp(s.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  const targetSpeed = 24 + s.throttle * 58;
  s.speed += (targetSpeed - s.speed) * dt * 0.55;
  s.speed -= Math.sin(s.pitch) * 26 * dt;
  if (input.brake) s.speed -= 34 * dt;
  s.speed = clamp(s.speed, 14, 96);

  // Attitude: pitch and bank chase the stick; bank turns the nose.
  // Below flying speed the nose drops on its own — the stall warning.
  const authority = clamp(s.speed / 46, 0.35, 1.15);
  const stall = s.speed < 26;
  const wantPitch = stall ? -0.34 : input.pitch * 0.52;
  s.pitch += (wantPitch - s.pitch) * Math.min(1, dt * 3.4 * authority);
  s.bank += (input.roll * 0.95 - s.bank) * Math.min(1, dt * 3.8 * authority);
  // Arcade-true turn: a banked biplane comes around inside a city block,
  // so a missed gate can be re-attacked instead of orbited forever.
  s.heading = wrapAngle(s.heading +
    (Math.tan(s.bank) * 21.5 / Math.max(24, s.speed) + input.yaw * 0.4) * dt);

  // Storm gusts: a slow sine shove plus a sharper crosswind near gates,
  // so the ring is earned, not parked through. Deterministic in time.
  s.gust = Math.sin(s.time * 0.7) * 0.6 + Math.sin(s.time * 1.9 + 1.3) * 0.4;

  const prev = { x: s.x, y: s.y, z: s.z };
  const vx = Math.sin(s.heading) * Math.cos(s.pitch) * s.speed;
  const vy = Math.cos(s.heading) * Math.cos(s.pitch) * s.speed;
  s.vspeed = Math.sin(s.pitch) * s.speed - (stall ? 7 : 0);
  s.x += (vx + s.gust * 3.2) * dt;
  s.y += vy * dt;
  s.z += s.vspeed * dt;
  s.z = Math.min(s.z, 340);

  // Gates, in order. Crossing the lit ring banks charge and score; a
  // close pass through its halo counts too, so the storm's shove at the
  // last moment does not rob a clean approach.
  const nextGate = GATES[s.gate];
  const nearGate = nextGate &&
    Math.hypot(s.x - nextGate.x, s.y - nextGate.y, s.z - nextGate.z) < nextGate.r * 0.92;
  if (s.gate < GATES.length && (nearGate || gateCrossed(nextGate, prev, s))) {
    s.charge = Math.min(WIN_CHARGE, s.charge + GATE_CHARGE);
    s.score += 250 + Math.round(s.speed);
    s.gate += 1;
    s.lastEvent = 'gate';
    s.message = s.gate >= GATES.length
      ? 'FULL CHARGE — LAND ON THE ROOFTOP STRIP'
      : `GATE ${s.gate} OF ${GATES.length} — CHARGE ${s.charge}%`;
    s.messageUntil = s.time + 3.2;
  }

  // Rooftop landing: gentle, aligned, slow, after the last gate.
  if (s.gate >= GATES.length && overRunway(s.x, s.y) &&
      s.z <= RUNWAY.roofZ + 2.5 && s.vspeed > -9) {
    const aligned = Math.abs(wrapAngle(s.heading)) < 0.5;
    if (aligned && s.speed < 58) {
      s.phase = 'landed';
      s.z = RUNWAY.roofZ + 1.6;
      s.landedAt = s.time;
      s.score += 1000 + Math.round(s.hull * 4) +
        Math.max(0, Math.round((TIME_LIMIT - s.time) * 6));
      s.lastEvent = 'landed';
      return s;
    }
    if (s.z <= RUNWAY.roofZ + 1.2 && s.vspeed <= -4) return crash(s, 'hard');
  }

  // Collisions: towers, then the flooded streets.
  const tower = towerAt(TOWERS, s.x, s.y, 2);
  if (tower && s.z < tower.h + 1.5 && !tower.runwayHost) {
    return crash(s, 'tower');
  }
  if (tower && tower.runwayHost && s.z < RUNWAY.roofZ - 2 &&
      !overRunway(s.x, s.y)) {
    return crash(s, 'tower');
  }
  if (s.z <= 3) return crash(s, 'water');

  // Grazing a crown costs hull and shakes the frame, once per pass.
  if (tower && s.z < tower.h + 7 && s.time > (s.grazeUntil || 0)) {
    s.hull -= 12;
    s.shake = 1;
    s.grazeUntil = s.time + 2.5;
    s.lastEvent = 'graze';
    s.message = 'CROWN GRAZE — HULL ' + Math.max(0, Math.round(s.hull)) + '%';
    s.messageUntil = s.time + 2.4;
    if (s.hull <= 0) return crash(s, 'hull');
  }

  if (s.time >= TIME_LIMIT) {
    s.phase = 'timeout';
    s.lastEvent = 'timeout';
  }
  return s;
}

function crash(s, why) {
  s.phase = 'crashed';
  s.hull = 0;
  s.shake = 1.6;
  s.lastEvent = 'crash:' + why;
  s.message = why === 'water' ? 'DOWN IN THE FLOOD'
    : why === 'hard' ? 'HARD ARRIVAL ON THE ROOF'
    : why === 'hull' ? 'THE STORM TOOK THE AIRFRAME'
    : 'INTO THE TOWERS';
  return s;
}

// Where the pilot should look next: gate centre, then the runway.
export function targetOf(s) {
  if (s.gate < GATES.length) return GATES[s.gate];
  return { x: RUNWAY.x, y: (RUNWAY.y0 + RUNWAY.y1) / 2, z: RUNWAY.roofZ + 6, r: 30 };
}

export function headingDeg(s) {
  return Math.round(((s.heading * 180 / Math.PI) % 360 + 360) % 360);
}
export const knots = (s) => Math.round(s.speed * 1.944);
export const feet = (s) => Math.round(s.z * 3.281 / 10) * 10;
