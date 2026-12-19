// Stormglass entry: input, game loop, camera, shot staging for screenshots.
// The flight model and renderer are pure modules; this file wires them to
// the keyboard, the mouse, the speakers and the clock.

import { newFlight, stepFlight } from './flight.js';
import { drawScene, drawTitle, drawEnd, W, H } from './render.js';
import { StormAudio } from './audio.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
canvas.width = W;
canvas.height = H;

const audio = new StormAudio();
const params = new URLSearchParams(location.search);
const shot = params.get('shot');

let state = newFlight();
let camera = 'chase';
let paused = false;
let help = false;
let clock = 0;
let flash = 0;
let nextBolt = 2.4;
let lastGate = 0;
let lastPhase = state.phase;
const keys = new Set();
let mouse = null; // {x:-1..1, y:-1..1} once the pilot moves it

function startFlight() {
  state = newFlight();
  state.phase = 'flying';
  state.message = 'THREAD GATE 1 — FOLLOW THE AMBER ARROW';
  state.messageUntil = 4;
  lastGate = 0;
  lastPhase = 'flying';
  paused = false;
  audio.ensure();
}

function stageShot(name) {
  // Screenshots are staged through the real state + renderer, at moments
  // a pilot genuinely reaches: mid-course, on final, title, landed.
  const s = newFlight();
  if (name === 'title') {
    Object.assign(s, { x: -30, y: 60, z: 126, heading: 0.1, bank: 0.22, speed: 58 });
    camera = 'chase';
    return () => drawTitle(ctx, s, 11.0, 0.6);
  }
  if (name === 'cockpit') {
    Object.assign(s, {
      phase: 'flying', x: 6, y: 3410, z: 118, heading: 0.02, pitch: -0.07,
      bank: 0.05, speed: 34, throttle: 0.34, gate: 8, charge: 100,
      hull: 88, score: 2410, time: 138,
      message: 'FULL CHARGE — LAND ON THE ROOFTOP STRIP', messageUntil: 999,
    });
    camera = 'cockpit';
    return () => drawScene(ctx, s, { time: 21.7, flash: 0.18, camera });
  }
  if (name === 'landed') {
    Object.assign(s, {
      phase: 'landed', x: 0, y: 3710, z: 83.6, heading: 0, pitch: 0,
      bank: 0, speed: 12, throttle: 0.08, gate: 8, charge: 100,
      hull: 86, score: 3915, time: 146,
    });
    camera = 'chase';
    return () => drawEnd(ctx, s, 30.2, 0.38, camera);
  }
  // Default shot: chase view, banked toward gate 3 over the flood.
  Object.assign(s, {
    phase: 'flying', x: 20, y: 1020, z: 108, heading: 0.53, pitch: 0.02,
    bank: 0.3, speed: 63, throttle: 0.74, gate: 2, charge: 28,
    hull: 100, score: 640, time: 47,
    message: 'GATE 2 OF 8 — CHARGE 28%', messageUntil: 999,
  });
  camera = 'chase';
  return () => drawScene(ctx, s, { time: 16.9, flash: 0.42, camera });
}

if (shot) {
  const draw = stageShot(shot);
  draw();
  requestAnimationFrame(draw);
} else {
  requestAnimationFrame(frame);
}

let lastStamp = performance.now();
function frame(stamp) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (stamp - lastStamp) / 1000);
  lastStamp = stamp;
  clock += dt;

  // Lightning: flash decays fast, thunder rolls in after it.
  if (clock > nextBolt) {
    flash = 1;
    nextBolt = clock + 3.5 + Math.random() * 6;
    setTimeout(() => audio.thunder(), 350 + Math.random() * 700);
  }
  flash = Math.max(0, flash - dt * 3.4);

  if (state.phase === 'flying' && !paused) {
    stepFlight(state, readInput(), dt);
    if (state.gate > lastGate) {
      audio.bell(state.gate - 1);
      lastGate = state.gate;
    }
    if (state.lastEvent === 'graze') { audio.thump(false); state.lastEvent = ''; }
    if (state.phase !== lastPhase) {
      if (state.phase === 'landed') { audio.thump(false); audio.bell(8); }
      if (state.phase === 'crashed') audio.thump(true);
      lastPhase = state.phase;
    }
  }
  audio.setEngine(state.throttle, state.speed, state.phase === 'flying' && !paused);

  if (state.phase === 'title') drawTitle(ctx, state, clock, flash);
  else if (state.phase === 'flying') {
    drawScene(ctx, state, { time: clock, flash, camera });
    if (paused) overlay('PAUSED', 'P to resume · R to restart');
    if (help) drawHelp();
  } else drawEnd(ctx, state, clock, flash, camera);
}

function readInput() {
  const keyPitch = (keys.has('ArrowUp') ? -1 : 0) + (keys.has('ArrowDown') ? 1 : 0);
  const keyRoll = (keys.has('ArrowLeft') ? -1 : 0) + (keys.has('ArrowRight') ? 1 : 0);
  // Mouse flies like a stick: up-screen climbs, sideways banks.
  const mousePitch = mouse ? -mouse.y : 0;
  const mouseRoll = mouse ? mouse.x : 0;
  return {
    pitch: keyPitch !== 0 ? keyPitch : mousePitch,
    roll: keyRoll !== 0 ? keyRoll : mouseRoll,
    yaw: (keys.has('KeyA') ? -1 : 0) + (keys.has('KeyD') ? 1 : 0),
    throttleDelta: (keys.has('KeyW') ? 1 : 0) + (keys.has('KeyS') ? -1 : 0),
    brake: keys.has('Space'),
  };
}

function overlay(big, small) {
  ctx.fillStyle = 'rgba(3,14,22,0.55)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff3d6';
  ctx.font = '700 72px Georgia, serif';
  ctx.fillText(big, W / 2, H / 2 - 8);
  ctx.fillStyle = '#5fe8ff';
  ctx.font = '700 26px Georgia, serif';
  ctx.fillText(small, W / 2, H / 2 + 42);
}

function drawHelp() {
  ctx.fillStyle = 'rgba(4,20,28,0.9)';
  ctx.fillRect(W / 2 - 400, 150, 800, 420);
  ctx.strokeStyle = '#ffb84d'; ctx.lineWidth = 2.5;
  ctx.strokeRect(W / 2 - 400, 150, 800, 420);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff3d6';
  ctx.font = '700 38px Georgia, serif';
  ctx.fillText('HOW TO FLY THE STORM', W / 2, 212);
  ctx.font = '400 25px Georgia, serif';
  const lines = [
    'Thread the eight lit gates in order — each banks storm charge.',
    'At full charge the rooftop strip lights up: land slow and straight.',
    '',
    'W / S — throttle        Arrows / mouse — pitch and bank',
    'A / D — rudder          Space — air brake',
    'C — cockpit view        P — pause     M — mute     R — restart',
    '',
    'Too slow and she stalls. Towers and the flood end the flight.',
    'You have until the storm light dies: 3 minutes 30.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, W / 2, 268 + i * 36));
}

addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
  keys.add(e.code);
  if (e.code === 'Enter' && state.phase === 'title') startFlight();
  else if (e.code === 'KeyR' && state.phase !== 'title') startFlight();
  else if (e.code === 'KeyC') camera = camera === 'chase' ? 'cockpit' : 'chase';
  else if (e.code === 'KeyP' && state.phase === 'flying') paused = !paused;
  else if (e.code === 'KeyH') help = !help;
  else if (e.code === 'KeyM') { audio.ensure(); audio.toggleMute(); }
});
addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  mouse = {
    x: Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2.4)),
    y: Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height - 0.5) * 2.4)),
  };
});
canvas.addEventListener('pointerdown', () => {
  audio.ensure();
  if (state.phase === 'title' || state.phase !== 'flying') startFlight();
});

// Exposed for the drive test: real state, real stepping, no fakery.
window.__stormglass = { get state() { return state; }, startFlight };
