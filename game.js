// Drift-driving demo (asset-free) using Three.js ES modules.
// Requirements: a local copy of Three.js module build at ./three.module.js
// (This file must be adjacent to index.html.)

import * as THREE from './three.module.js';

// -----------------------------
// Small helpers
// -----------------------------

const DEG = Math.PI / 180;

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function expSmoothing(lambda, dt) {
  // Returns a [0..1] smoothing factor independent of frame rate.
  return 1 - Math.exp(-lambda * dt);
}

function wrapPi(a) {
  // Wrap angle to [-PI, PI]
  a = (a + Math.PI) % (2 * Math.PI);
  if (a < 0) a += 2 * Math.PI;
  return a - Math.PI;
}

function angleDelta(a, b) {
  // Smallest signed difference from a to b: b - a in [-PI, PI]
  return wrapPi(b - a);
}

function smoothDampAngle(current, target, smoothing, dt) {
  // Exponential smoothing on a wrapped angle.
  const d = angleDelta(current, target);
  return wrapPi(current + d * smoothing);
}

// -----------------------------
// State
// -----------------------------

const state = {
  // three
  scene: null,
  camera: null,
  renderer: null,
  clock: null,

  // objects
  carRoot: null, // position only
  carVisual: null, // rotated for exaggerated drift visuals
  ground: null,

  // car physics
  pos: new THREE.Vector3(0, 0, 0),
  vel: new THREE.Vector3(0, 0, 0),
  physicsYaw: 0, // yaw used for physics forward/right vectors
  driftAngle: 0, // signed, radians (physicsYaw - travelYaw)

  // drift / mode machine
  drifting: false,
  donut: false,
  recovering: false,
  spinOut: false,

  driftHold: 0, // seconds holding space
  lastDriftSign: 1,

  // recovery
  recoveryT: 0,
  recoveryFromAbsDeg: 0,
  recoveryTargetYaw: 0,
  recoverySign: 1,

  // spin-out
  spinT: 0,
  spinDuration: 0,
  spinYawVel: 0,

  // camera
  camYaw: 0,
  orbitAngle: 0,

  // input
  keys: Object.create(null),
  spaceTap: 0, // one-frame pulse on keydown

  // smoke particles
  smoke: {
    pool: [],
    active: [],
    spawnAcc: 0,
  },

  // ui
  ui: {
    drift: null,
    angle: null,
    speed: null,
    barLeft: null,
    barRight: null,
    fileHint: null,
  },
};

function getCameraYawNow() {
  // Camera facing direction projected onto XZ plane.
  // Used for recovery so the \"new straight\" matches the *current* camera view.
  const f = new THREE.Vector3();
  state.camera.getWorldDirection(f);
  return Math.atan2(f.x, f.z);
}

// -----------------------------
// initScene() — scene setup
// -----------------------------

function initScene() {
  const canvas = document.querySelector('#c');

  // Basic local-file diagnostic: if module import was blocked, this file won't run.
  // But some browsers block nested module imports; show a hint if rendering never starts.
  state.ui.fileHint = document.querySelector('#fileHint');

  // UI elements
  state.ui.drift = document.querySelector('#uiDrift');
  state.ui.angle = document.querySelector('#uiAngle');
  state.ui.speed = document.querySelector('#uiSpeed');
  state.ui.barLeft = document.querySelector('#barLeft');
  state.ui.barRight = document.querySelector('#barRight');

  // Renderer
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = false; // keep lightweight
  state.renderer = renderer;

  // Scene + camera
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0f14);
  state.scene = scene;

  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 300);
  camera.position.set(0, 6, 10);
  state.camera = camera;

  // Lighting (simple + low-poly look)
  const hemi = new THREE.HemisphereLight(0xbfd7ff, 0x2a2f36, 1.05);
  scene.add(hemi);

  const dir = new THREE.DirectionalLight(0xffffff, 0.85);
  dir.position.set(8, 14, 6);
  scene.add(dir);

  // Ground plane
  const groundGeo = new THREE.PlaneGeometry(240, 240, 1, 1);
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x5a6068, roughness: 1, metalness: 0 });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0;
  scene.add(ground);
  state.ground = ground;

  // Faint lane lines (optional, asset-free) — thin boxes
  const lineMat = new THREE.MeshStandardMaterial({ color: 0x707780, roughness: 1, metalness: 0 });
  for (let i = -2; i <= 2; i++) {
    const g = new THREE.BoxGeometry(0.12, 0.02, 200);
    const m = new THREE.Mesh(g, lineMat);
    m.position.set(i * 4, 0.011, 0);
    scene.add(m);
  }

  // Car (low poly, boxes + cylinders)
  state.carRoot = new THREE.Group();
  state.carRoot.position.copy(state.pos);
  scene.add(state.carRoot);

  state.carVisual = buildCarVisual();
  state.carRoot.add(state.carVisual);

  // Smoke particle pool
  initSmoke();

  // Clock
  state.clock = new THREE.Clock();

  // Events
  window.addEventListener('resize', onResize);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  // Start direction
  state.physicsYaw = 0;
  state.camYaw = 0;

  // Local-file hint timeout: if renderLoop never flips this, show hint.
  setTimeout(() => {
    if (state.ui.fileHint && !state._firstFrameRendered) {
      state.ui.fileHint.hidden = false;
    }
  }, 800);
}

function buildCarVisual() {
  const car = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2f80ff, roughness: 0.9, metalness: 0.0 });
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0x1a2330, roughness: 0.8, metalness: 0.0 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x14181e, roughness: 1.0, metalness: 0.0 });

  // Chassis
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.38, 3.2), bodyMat);
  chassis.position.set(0, 0.32, 0);
  car.add(chassis);

  // Cabin
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.44, 1.45), cabinMat);
  cabin.position.set(0, 0.66, -0.25);
  car.add(cabin);

  // Simple bumper blocks
  const bumpF = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.22, 0.35), darkMat);
  bumpF.position.set(0, 0.24, 1.62);
  car.add(bumpF);

  const bumpR = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.22, 0.35), darkMat);
  bumpR.position.set(0, 0.24, -1.62);
  car.add(bumpR);

  // Wheels
  const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.22, 10);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x20242b, roughness: 1.0, metalness: 0.0 });

  const wheelOffsets = [
    [+0.92, 0.22, +1.08],
    [-0.92, 0.22, +1.08],
    [+0.92, 0.22, -1.08],
    [-0.92, 0.22, -1.08],
  ];

  for (const [x, y, z] of wheelOffsets) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(x, y, z);
    car.add(w);
  }

  // Keep perfectly flat
  car.position.y = 0;

  return car;
}

function initSmoke() {
  const smokeMat = new THREE.MeshBasicMaterial({ color: 0xcfd6df, transparent: true, opacity: 0.0, depthWrite: false });
  const geo = new THREE.IcosahedronGeometry(0.16, 0); // low-poly puff

  const poolSize = 140;
  for (let i = 0; i < poolSize; i++) {
    const m = new THREE.Mesh(geo, smokeMat.clone());
    m.visible = false;
    m.userData.life = 0;
    m.userData.maxLife = 0;
    m.userData.vel = new THREE.Vector3();
    state.scene.add(m);
    state.smoke.pool.push(m);
  }
}

// -----------------------------
// handleInput() — WASD/space state
// -----------------------------

function onKeyDown(e) {
  const k = e.key.toLowerCase();

  if (k === ' ') {
    // One-frame drift burst pulse
    state.spaceTap = 1;
    state.keys.space = true;
    e.preventDefault();
    return;
  }

  state.keys[k] = true;

  if (k === 'r') {
    resetCar();
  }
}

function onKeyUp(e) {
  const k = e.key.toLowerCase();
  if (k === ' ') {
    state.keys.space = false;
    e.preventDefault();
    return;
  }
  state.keys[k] = false;
}

function handleInput() {
  const forward = (state.keys.w ? 1 : 0) + (state.keys.s ? -1 : 0);
  const steer = (state.keys.d ? 1 : 0) + (state.keys.a ? -1 : 0);
  const space = !!state.keys.space;

  return { forward: clamp(forward, -1, 1), steer: clamp(steer, -1, 1), space };
}

// -----------------------------
// updateDrift(deltaTime) — drift physics / state machine
// -----------------------------

function updateDrift(dt, input) {
  // Compute current travel yaw from velocity.
  const speed = state.vel.length();
  const travelYaw = speed > 0.05 ? Math.atan2(state.vel.x, state.vel.z) : state.physicsYaw;
  state.driftAngle = wrapPi(state.physicsYaw - travelYaw);

  const absDeg = Math.abs(state.driftAngle) / DEG;
  const steerSign = input.steer !== 0 ? Math.sign(input.steer) : state.lastDriftSign;

  // If user is holding space, track hold time.
  if (input.space) state.driftHold += dt;
  else state.driftHold = 0;

  // Donut entry condition (65–80° while holding space)
  const inDonutBand = absDeg >= 65 && absDeg <= 80;

  // Recovery begins when space is released after drifting/donut.
  if (!input.space && (state.drifting || state.donut) && !state.recovering && !state.spinOut) {
    const camYawNow = getCameraYawNow();
    state.recovering = true;
    state.drifting = false;
    state.donut = false;
    state.recoveryT = 0;
    state.recoveryFromAbsDeg = absDeg;
    state.recoveryTargetYaw = camYawNow; // new straight aligns to camera facing direction
    const d = angleDelta(state.physicsYaw, state.recoveryTargetYaw);
    state.recoverySign = Math.sign(d) || state.lastDriftSign;
  }

  // Drift entry: A/D then SPACE (hold or tap)
  // (We allow entry if space held and steer engaged while moving.)
  const canStartDrift = input.space && input.steer !== 0 && speed > 0.7;
  if (canStartDrift && !state.drifting && !state.donut && !state.recovering && !state.spinOut) {
    state.drifting = true;
    state.lastDriftSign = steerSign;
  }

  // Spin-out: if angle exceeds 80°, lose control and spin then recover.
  // We also make spin-outs more likely when you "kick" (tap space) at high angles.
  const spinOutThreshold = 80;
  const wantsSpin = absDeg > spinOutThreshold || (absDeg > 75 && state.spaceTap && input.space);

  if (wantsSpin && (state.drifting || state.donut) && !state.spinOut) {
    state.spinOut = true;
    state.drifting = false;
    state.donut = false;
    state.recovering = false;

    state.spinT = 0;
    state.spinDuration = lerp(0.55, 0.85, clamp((absDeg - 80) / 25, 0, 1));
    // 180–360° total spin, direction based on drift sign.
    const totalSpin = lerp(Math.PI, Math.PI * 2.0, Math.random());
    state.spinYawVel = (totalSpin / state.spinDuration) * steerSign;
  }

  // Donut mode latch while holding space in donut band.
  if (!state.spinOut && input.space && state.drifting && inDonutBand && speed > 0.6) {
    state.donut = true;
    state.drifting = false;
  }

  // Behavior per mode:

  if (state.spinOut) {
    // Full loss of control: yaw spins, velocity bleeds.
    state.spinT += dt;
    state.physicsYaw = wrapPi(state.physicsYaw + state.spinYawVel * dt);

    // Heavy speed bleed during spin
    state.vel.multiplyScalar(Math.exp(-3.0 * dt));

    if (state.spinT >= state.spinDuration) {
      const camYawNow = getCameraYawNow();
      state.spinOut = false;
      // After spin, recover to camera-forward
      state.recovering = true;
      state.recoveryT = 0;
      state.recoveryFromAbsDeg = Math.max(60, absDeg);
      state.recoveryTargetYaw = camYawNow;
      const d = angleDelta(state.physicsYaw, state.recoveryTargetYaw);
      state.recoverySign = Math.sign(d) || state.lastDriftSign;
    }

    return;
  }

  if (state.donut) {
    // Donut mode: sustained circles, speed tightens gradually.
    // Steering sign sets spin direction; if no steer, keep last.
    state.lastDriftSign = steerSign;

    const donutSign = state.lastDriftSign;
    const donutYawRate = 2.35; // rad/s
    // Slower/smoother at higher drift
    const yawScale = lerp(0.9, 0.55, clamp((absDeg - 65) / 15, 0, 1));
    state.physicsYaw = wrapPi(state.physicsYaw + donutSign * donutYawRate * yawScale * dt);

    // Tighten circle by reducing forward speed toward a low target.
    // This makes the donut feel like it "binds up" into a tighter loop.
    const forward = forwardDir(state.physicsYaw);
    const right = rightDir(state.physicsYaw);

    const vF = state.vel.dot(forward);
    const vR = state.vel.dot(right);

    const targetVF = 2.0; // small forward motion
    const targetVR = -donutSign * 5.2; // mostly lateral

    const t = expSmoothing(2.0, dt);
    const newVF = lerp(vF, targetVF, t);
    const newVR = lerp(vR, targetVR, t);

    state.vel.copy(forward.multiplyScalar(newVF).add(right.multiplyScalar(newVR)));

    // Exit donut when space released (handled by recovery trigger above)
    return;
  }

  if (state.recovering) {
    // Recovery aligns car to camera direction ("new straight").
    state.recoveryT += dt;

    // Overshoot profile: oversteer past target, then settle.
    // <45°: -10° then +5° -> 0
    // >45°: -25° then +10° -> 0
    const big = state.recoveryFromAbsDeg > 45;
    // Overshoot direction depends on which side of the target we're approaching from.
    // First bump goes *past* the target (same direction as the needed rotation),
    // second bump comes back the other way, then settles to 0.
    const a1 = state.recoverySign * (big ? 25 : 10) * DEG;
    const a2 = -state.recoverySign * (big ? 10 : 5) * DEG;

    // Smooth 2-bump curve: 0 -> a1 -> a2 -> 0
    // Use time-normalized easing; longer recovery for bigger angles.
    const dur = lerp(0.55, 1.05, clamp((state.recoveryFromAbsDeg - 15) / 65, 0, 1));
    const u = clamp(state.recoveryT / dur, 0, 1);

    const s1 = smoothstep(0.0, 0.45, u);
    const s2 = smoothstep(0.45, 0.75, u);
    const s3 = smoothstep(0.75, 1.0, u);

    let overshoot = 0;
    if (u < 0.45) overshoot = lerp(0, a1, s1);
    else if (u < 0.75) overshoot = lerp(a1, a2, s2);
    else overshoot = lerp(a2, 0, s3);

    const yawSmoothing = expSmoothing(7.0, dt);
    state.physicsYaw = smoothDampAngle(state.physicsYaw, wrapPi(state.recoveryTargetYaw + overshoot), yawSmoothing, dt);

    // Increase grip to pull velocity back under the car.
    applyGrip(dt, /*drifting=*/false, /*recoverBoost=*/true);

    // End recovery when within ±3° of new straight AND lateral slip small.
    const deltaYawDeg = Math.abs(angleDelta(state.physicsYaw, state.recoveryTargetYaw)) / DEG;

    const forward = forwardDir(state.physicsYaw);
    const right = rightDir(state.physicsYaw);
    const vR = Math.abs(state.vel.dot(right));

    if (deltaYawDeg <= 3 && vR < 0.55) {
      state.recovering = false;
      // Lock exactly to new straight for crisp finish (still smooth because we waited).
      state.physicsYaw = state.recoveryTargetYaw;
    }

    return;
  }

  // Normal drift behavior (diagonal drift zone 0–65°; can be pushed towards donut band)
  if (state.drifting) {
    state.lastDriftSign = steerSign;

    // Holding space reduces forward acceleration slightly and increases yaw freedom.
    // Steering while holding space can smoothly increase/decrease drift angle.
    // Tapping space gives a quick "burst" by adding a sideways kick.

    // Push yaw with steering; rotation response is fast at low angles, slower at high angles.
    const angle01 = clamp(absDeg / 80, 0, 1);
    const baseYawRate = 2.8; // rad/s
    const yawResponse = lerp(1.0, 0.55, angle01); // slower at high angles

    // Extra freedom while holding space.
    const freedom = input.space ? 1.15 : 1.0;

    state.physicsYaw = wrapPi(state.physicsYaw + input.steer * baseYawRate * yawResponse * freedom * dt);

    // Space tap burst: clutch-kick sideways impulse
    if (state.spaceTap && input.space && input.steer !== 0) {
      const right = rightDir(state.physicsYaw);
      const burst = clamp(speed, 0, 18) * 0.35;
      state.vel.add(right.multiplyScalar(input.steer * burst));
    }

    // If space is not held anymore, recovery will start via trigger at top.
    // If speed drops too much, stop drifting.
    if (speed < 0.55 && !input.space) {
      state.drifting = false;
    }

    return;
  }

  // Not drifting/donut/recovering/spinOut: nothing special.
}

function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function forwardDir(yaw) {
  // World forward (z+) with yaw around Y.
  return new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
}

function rightDir(yaw) {
  // Right vector given our forward convention.
  return new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
}

// -----------------------------
// updateMovement(deltaTime) — momentum & acceleration
// -----------------------------

function updateMovement(dt, input) {
  const speed = state.vel.length();

  // Engine / brake model (very simple)
  const accel = 18.0; // units / s^2
  const reverseAccel = 12.0;

  // Drift reduces forward acceleration to ~75%
  const driftAccelScale = 0.75;

  const engineScale = (state.drifting || state.donut) ? driftAccelScale : 1.0;

  const yaw = state.physicsYaw;
  const fwd = forwardDir(yaw);
  const right = rightDir(yaw);

  // Decompose velocity into car-local frame.
  let vF = state.vel.dot(fwd);
  let vR = state.vel.dot(right);

  // Apply engine force along forward axis.
  if (input.forward > 0) {
    vF += accel * engineScale * dt;
  } else if (input.forward < 0) {
    vF -= reverseAccel * dt;
  }

  // Mild braking when opposite direction pressed
  if (input.forward > 0 && vF < 0) vF *= Math.exp(-6.0 * dt);
  if (input.forward < 0 && vF > 0) vF *= Math.exp(-6.0 * dt);

  // Top speed clamp
  const maxSpeed = 26;
  vF = clamp(vF, -10, maxSpeed);

  // Global drag (keeps things controllable)
  const drag = state.drifting || state.donut ? 0.55 : 0.65;
  const dragMul = Math.exp(-drag * dt);
  vF *= dragMul;
  vR *= dragMul;

  // Grip pulls lateral slip down (momentum-based; less grip while drifting).
  // During recovery we apply stronger grip via applyGrip().
  state.vel.copy(fwd.multiplyScalar(vF).add(right.multiplyScalar(vR)));

  // Steering in normal mode (not drifting): turn yaw based on speed.
  // When drifting/donut/spinOut/recovering we already manage yaw elsewhere.
  if (!state.drifting && !state.donut && !state.spinOut && !state.recovering) {
    const steerRate = 2.5; // rad/s
    const speedFactor = clamp(speed / 10, 0.2, 1.0);
    state.physicsYaw = wrapPi(state.physicsYaw + input.steer * steerRate * speedFactor * dt);
  }

  // Apply grip after yaw updates.
  applyGrip(dt, state.drifting || state.donut, /*recoverBoost=*/false);

  // Integrate position
  state.pos.add(state.vel.clone().multiplyScalar(dt));

  // Keep car on ground plane
  state.pos.y = 0;
  state.carRoot.position.copy(state.pos);
}

function applyGrip(dt, drifting, recoverBoost) {
  const yaw = state.physicsYaw;
  const fwd = forwardDir(yaw);
  const right = rightDir(yaw);

  // Decompose
  let vF = state.vel.dot(fwd);
  let vR = state.vel.dot(right);

  const speed = Math.sqrt(vF * vF + vR * vR);

  // Lateral friction controls how quickly we remove sideways slip.
  // Normal: high (snappy). Drift: low (slides). Recovery: ramps high.
  let latFriction = drifting ? 1.55 : 4.8;
  if (recoverBoost) {
    // Recovery speed depends on previous drift angle (handled by yaw easing);
    // we still increase lateral grip so the car "finds" the new straight.
    latFriction = 7.2;
  }

  // At very low speed, grip ramps up to prevent endless sliding.
  const lowSpeedBoost = lerp(1.0, 2.2, clamp((1.8 - speed) / 1.8, 0, 1));
  latFriction *= lowSpeedBoost;

  const latMul = Math.exp(-latFriction * dt);
  vR *= latMul;

  // Small forward traction while drifting so you still carry momentum.
  // (Keeps ~70–80% forward feel.)
  if (drifting) {
    vF *= Math.exp(-0.35 * dt);
  }

  state.vel.copy(fwd.multiplyScalar(vF).add(right.multiplyScalar(vR)));
}

// -----------------------------
// updateCamera() — chase/orbit logic
// -----------------------------

function updateCamera(dt) {
  const cam = state.camera;

  // Determine a stable "camera forward" yaw.
  // In normal chase: follow travel direction (or physics yaw if almost stopped).
  const speed = state.vel.length();
  const travelYaw = speed > 0.05 ? Math.atan2(state.vel.x, state.vel.z) : state.physicsYaw;

  if (state.donut) {
    // Donut orbit camera: smooth orbit around car at fixed radius.
    state.orbitAngle = wrapPi(state.orbitAngle + (1.05 * dt) * state.lastDriftSign);

    const radius = 9.0;
    const height = 4.2;

    const ox = Math.sin(state.orbitAngle) * radius;
    const oz = Math.cos(state.orbitAngle) * radius;

    const desiredPos = new THREE.Vector3(state.pos.x + ox, state.pos.y + height, state.pos.z + oz);

    cam.position.lerp(desiredPos, expSmoothing(4.0, dt));
    cam.lookAt(state.pos.x, state.pos.y + 1.0, state.pos.z);

    // Camera "facing" for recovery: use its view direction on XZ.
    const f = new THREE.Vector3();
    cam.getWorldDirection(f);
    state.camYaw = Math.atan2(f.x, f.z);

    return;
  }

  // Chase camera behind the car, based on travel direction.
  state.camYaw = smoothDampAngle(state.camYaw, travelYaw, expSmoothing(7.0, dt), dt);

  const behind = new THREE.Vector3(Math.sin(state.camYaw), 0, Math.cos(state.camYaw)).multiplyScalar(-8.5);
  const desiredPos = new THREE.Vector3(state.pos.x, state.pos.y + 4.4, state.pos.z).add(behind);

  cam.position.lerp(desiredPos, expSmoothing(6.5, dt));
  cam.lookAt(state.pos.x, state.pos.y + 1.05, state.pos.z);
}

// -----------------------------
// Smoke particles
// -----------------------------

function updateSmoke(dt) {
  // Spawn intensity scales with drift angle and speed.
  const speed = state.vel.length();
  const absDeg = Math.abs(state.driftAngle) / DEG;

  const driftingNow = state.drifting || state.donut || state.recovering;
  const intensity = driftingNow ? clamp((absDeg / 80) * (speed / 14), 0, 1) : 0;

  state.smoke.spawnAcc += dt * (8 + 32 * intensity);

  // Spawn near rear tires
  if (intensity > 0.05) {
    while (state.smoke.spawnAcc >= 1) {
      state.smoke.spawnAcc -= 1;
      spawnSmokePuff(intensity);
    }
  } else {
    state.smoke.spawnAcc = 0;
  }

  // Update puffs
  for (let i = state.smoke.active.length - 1; i >= 0; i--) {
    const p = state.smoke.active[i];
    p.userData.life += dt;
    const t = p.userData.life / p.userData.maxLife;

    p.position.add(p.userData.vel.clone().multiplyScalar(dt));
    p.scale.setScalar(lerp(0.7, 2.2, t));

    const opacity = (1 - t) * 0.35;
    p.material.opacity = opacity;

    if (t >= 1) {
      p.visible = false;
      state.smoke.active.splice(i, 1);
      state.smoke.pool.push(p);
    }
  }
}

function spawnSmokePuff(intensity) {
  const p = state.smoke.pool.pop();
  if (!p) return;

  // Rear wheel positions in car-visual local space
  const rearZ = -1.05;
  const leftX = -0.85;
  const rightX = 0.85;

  const travelYaw = state.vel.length() > 0.05 ? Math.atan2(state.vel.x, state.vel.z) : state.physicsYaw;
  const driftAngle = wrapPi(state.physicsYaw - travelYaw);

  // Visual exaggeration (rear swing): multiply drift angle by ~2.0
  const visualYaw = wrapPi(travelYaw + driftAngle * 2.0);

  const basisF = forwardDir(visualYaw);
  const basisR = rightDir(visualYaw);

  const base = state.pos.clone().add(new THREE.Vector3(0, 0.14, 0));
  const side = (Math.random() < 0.5) ? leftX : rightX;
  const local = basisR.clone().multiplyScalar(side).add(basisF.clone().multiplyScalar(rearZ));

  p.position.copy(base.add(local));

  const out = basisR.clone().multiplyScalar((Math.random() * 2 - 1) * 0.7);
  const back = basisF.clone().multiplyScalar(-1.2 - Math.random() * 1.4);

  p.userData.vel.set(0, 0, 0)
    .add(out)
    .add(back)
    .add(new THREE.Vector3(0, 0.55 + Math.random() * 0.65, 0))
    .multiplyScalar(0.9 + intensity * 1.1);

  p.userData.life = 0;
  p.userData.maxLife = lerp(0.55, 1.0, Math.random());

  p.material.opacity = 0.0;
  p.visible = true;

  state.smoke.active.push(p);
}

// -----------------------------
// UI
// -----------------------------

function updateUI() {
  const speed = state.vel.length();
  const absDeg = Math.abs(state.driftAngle) / DEG;

  const driftOn = state.drifting || state.donut || state.recovering || state.spinOut;
  state.ui.drift.textContent = driftOn ? (state.donut ? 'DONUT' : state.spinOut ? 'SPIN' : 'ON') : 'OFF';
  state.ui.drift.style.color = driftOn ? '#e7edf5' : '#9fb0c2';

  state.ui.angle.textContent = `${Math.round(absDeg)}°`;
  state.ui.speed.textContent = `${Math.round(speed * 10)}`;

  // Mirror bar left/right (0..80°)
  const pct = clamp(absDeg / 80, 0, 1);
  const px = Math.round(pct * 220);

  const isLeft = state.driftAngle < 0;
  state.ui.barLeft.style.width = isLeft ? `${px}px` : '0px';
  state.ui.barRight.style.width = !isLeft ? `${px}px` : '0px';
}

// -----------------------------
// renderLoop() — main animation loop
// -----------------------------

function renderLoop() {
  const dtRaw = state.clock.getDelta();
  const dt = clamp(dtRaw, 0, 1 / 30); // keep stable under hiccups

  const input = handleInput();

  // Update drift state machine first (sets yaw behavior in special modes).
  updateDrift(dt, input);

  // Update movement (momentum + engine), then camera.
  updateMovement(dt, input);
  updateCamera(dt);

  // Visual yaw exaggeration: show rear swing by rendering at travelYaw + driftAngle*2.
  const speed = state.vel.length();
  const travelYaw = speed > 0.05 ? Math.atan2(state.vel.x, state.vel.z) : state.physicsYaw;
  const driftAngle = wrapPi(state.physicsYaw - travelYaw);
  const visualYaw = wrapPi(travelYaw + driftAngle * 2.0);

  state.carVisual.rotation.y = visualYaw;

  // Particles + UI
  updateSmoke(dt);
  updateUI();

  state.renderer.render(state.scene, state.camera);

  state.spaceTap = 0;
  state._firstFrameRendered = true;

  requestAnimationFrame(renderLoop);
}

// -----------------------------
// Utilities
// -----------------------------

function resetCar() {
  state.pos.set(0, 0, 0);
  state.vel.set(0, 0, 0);
  state.physicsYaw = 0;
  state.driftAngle = 0;

  state.drifting = false;
  state.donut = false;
  state.recovering = false;
  state.spinOut = false;

  state.driftHold = 0;
  state.lastDriftSign = 1;

  state.recoveryT = 0;
  state.recoveryFromAbsDeg = 0;
  state.recoveryTargetYaw = 0;

  state.spinT = 0;
  state.spinDuration = 0;
  state.spinYawVel = 0;

  state.orbitAngle = 0;

  state.carRoot.position.copy(state.pos);
}

function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  state.camera.aspect = w / h;
  state.camera.updateProjectionMatrix();
  state.renderer.setSize(w, h);
}

// Boot
try {
  initScene();
  renderLoop();
} catch (err) {
  // If the module import fails in a file:// context, the script may not execute.
  // If it does execute but errors, show a helpful hint.
  const hint = document.querySelector('#fileHint');
  if (hint) hint.hidden = false;
  // eslint-disable-next-line no-console
  console.error(err);
}
