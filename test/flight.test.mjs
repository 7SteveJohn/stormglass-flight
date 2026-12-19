// Stormglass flight tests: a scripted pilot flies the whole mission
// through the real model — gates, charge, rooftop landing — plus the
// losing paths (tower, flood, stall, timeout). Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { newFlight, stepFlight, targetOf, wrapAngle } from '../game/src/flight.js';
import { GATES, RUNWAY } from '../game/src/world.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// A calm test pilot: bank toward the target bearing, pitch toward its
// altitude, throttle for cruise — then slow right down for the roof.
function autopilot(s) {
  const t = targetOf(s);
  const landing = s.gate >= GATES.length;
  const aimY = landing ? RUNWAY.y0 + 60 : t.y;
  const bearing = Math.atan2(t.x - s.x, aimY - s.y);
  const rel = wrapAngle(bearing - s.heading);
  // Glide slope: stay above the roofline until the threshold, then sink.
  const toThreshold = RUNWAY.y0 - s.y;
  const wantAlt = landing
    ? (toThreshold > 120 ? RUNWAY.roofZ + 34
      : Math.max(RUNWAY.roofZ + 2, RUNWAY.roofZ + 2 + toThreshold * 0.24))
    : t.z;
  const altErr = wantAlt - s.z;
  const wantSpeed = landing ? 38 : 62;
  return {
    pitch: clamp(altErr * 0.035 - s.vspeed * 0.012, -0.75, 0.75),
    roll: clamp(rel * 1.7, -0.85, 0.85),
    yaw: clamp(rel * 0.6, -0.5, 0.5),
    throttleDelta: clamp((wantSpeed - s.speed) * 0.08, -1, 1),
    brake: landing && s.speed > 48,
  };
}

test('a full sortie: eight gates, full charge, rooftop landing', () => {
  const s = newFlight();
  s.phase = 'flying';
  let steps = 0;
  while (s.phase === 'flying' && steps < 60 * 240) {
    stepFlight(s, autopilot(s), 1 / 60);
    steps++;
  }
  assert.equal(s.phase, 'landed', `ended ${s.phase} gate=${s.gate} pos=${s.x|0},${s.y|0},${s.z|0} msg=${s.message}`);
  assert.equal(s.gate, GATES.length);
  assert.equal(s.charge, 100);
  assert.ok(s.hull > 0, 'hull survives');
  assert.ok(s.score > 2500, `score ${s.score}`);
  assert.ok(s.time < 210, `time ${s.time}`);
});

test('flying into a tower ends the flight', () => {
  const s = newFlight();
  s.phase = 'flying';
  Object.assign(s, { x: 300, y: 60, z: 40, heading: 0, speed: 60, throttle: 0.8 });
  for (let i = 0; i < 60 * 20 && s.phase === 'flying'; i++) {
    stepFlight(s, { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0, brake: false }, 1 / 60);
  }
  assert.equal(s.phase, 'crashed');
});

test('descending into the flood ends the flight', () => {
  const s = newFlight();
  s.phase = 'flying';
  Object.assign(s, { x: 75, y: 0, z: 30, heading: 0, speed: 50, throttle: 0.4 });
  for (let i = 0; i < 60 * 30 && s.phase === 'flying'; i++) {
    stepFlight(s, { pitch: -0.8, roll: 0, yaw: 0, throttleDelta: -1, brake: false }, 1 / 60);
  }
  assert.equal(s.phase, 'crashed');
  assert.match(s.message, /FLOOD/);
});

test('slow flight stalls: the nose drops on its own', () => {
  const s = newFlight();
  s.phase = 'flying';
  Object.assign(s, { z: 220, speed: 20, throttle: 0, pitch: 0.3 });
  for (let i = 0; i < 120; i++) {
    stepFlight(s, { pitch: 1, roll: 0, yaw: 0, throttleDelta: 0, brake: true }, 1 / 60);
  }
  assert.ok(s.pitch < 0, `pitch ${s.pitch}`);
  assert.ok(s.vspeed < 0, `vspeed ${s.vspeed}`);
});

test('the storm light runs out', () => {
  const s = newFlight();
  s.phase = 'flying';
  s.time = 209.5;
  Object.assign(s, { z: 220, speed: 60, throttle: 0.8 });
  for (let i = 0; i < 120 && s.phase === 'flying'; i++) {
    stepFlight(s, { pitch: 0, roll: 0.4, yaw: 0, throttleDelta: 0, brake: false }, 1 / 60);
  }
  assert.equal(s.phase, 'timeout');
});

test('gates only count in order', () => {
  const s = newFlight();
  s.phase = 'flying';
  // Cross gate 2's plane dead-centre while gate 1 is still next.
  Object.assign(s, { x: GATES[1].x, y: GATES[1].y - 30, z: GATES[1].z, heading: 0, speed: 60, throttle: 0.8 });
  for (let i = 0; i < 90; i++) {
    stepFlight(s, { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0, brake: false }, 1 / 60);
  }
  assert.equal(s.gate, 0);
  assert.equal(s.charge, 0);
});
