import * as THREE from 'three';

// ============================================================================
// TUNING CONSTANTS - Easy to adjust for feel
// ============================================================================

// Movement
const ACCELERATION = 0.12;
const BRAKE_FORCE = 0.15;
const MAX_SPEED = 0.6;
const BASE_FRICTION = 0.98; // Normal grip friction
const DRIFT_FRICTION = 0.94; // Reduced friction when drifting (~70% grip)

// Steering
const STEERING_RATE = 0.08; // Base steering sensitivity
const DRIFT_STEERING_RATE = 0.02; // Increased steering in drift mode (tuned for ~1.25s to turn 90°)
const TURN_LERP = 0.08; // Smoothness of yaw interpolation (0.05-0.1 range)
const SPEED_TURN_SCALE = 0.3; // How much speed affects turn width

// Drift
const DRIFT_ANGLE_RATE = 0.15; // How quickly drift angle builds up
const DRIFT_ANGLE_DECAY = 0.92; // How quickly drift angle reduces when not steering
const DRIFT_VELOCITY_BLEND = 0.15; // Grip strength in drift mode (lower = more slide, velocity lags behind yaw more)

// Camera
const CAMERA_DISTANCE = 10;
const CAMERA_HEIGHT = 5;
const CAMERA_FOLLOW_SPEED = 0.1;
const CAMERA_YAW_LAG = 0.15; // How much camera trails during drift

// Smoke
const SMOKE_SPAWN_RATE = 0.25; // Probability per frame when drifting

// ============================================================================
// GAME STATE
// ============================================================================

const state = {
    keys: {},
    steeringHoldTime: { a: 0, d: 0 },
    car: {
        position: new THREE.Vector3(0, 0.5, 0),
        velocity: new THREE.Vector3(0, 0, 0),
        yaw: 0, // Current facing direction
        targetYaw: 0, // Target heading (lerps toward this)
        driftAngle: 0, // Sideways yaw offset during drift
        speed: 0,
        visualDriftOffset: 0 // Smooth visual drift angle for car mesh
    },
    camera: {
        position: new THREE.Vector3(0, CAMERA_HEIGHT, CAMERA_DISTANCE),
        targetYaw: 0 // Camera yaw with lag
    },
    smokeParticles: [],
    lastTime: performance.now()
};

// ============================================================================
// THREE.JS SETUP
// ============================================================================

let scene, camera, renderer, carMesh, wheels, smokeMaterial;

function initScene() {
    // Scene
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1a1a1a);
    scene.fog = new THREE.Fog(0x1a1a1a, 50, 200);

    // Camera
    camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.copy(state.camera.position);

    // Renderer
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    document.getElementById('canvas-container').appendChild(renderer.domElement);

    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionalLight.position.set(10, 20, 10);
    directionalLight.castShadow = true;
    directionalLight.shadow.mapSize.width = 2048;
    directionalLight.shadow.mapSize.height = 2048;
    directionalLight.shadow.camera.near = 0.5;
    directionalLight.shadow.camera.far = 50;
    directionalLight.shadow.camera.left = -20;
    directionalLight.shadow.camera.right = 20;
    directionalLight.shadow.camera.top = 20;
    directionalLight.shadow.camera.bottom = -20;
    scene.add(directionalLight);

    // Ground
    const groundGeometry = new THREE.PlaneGeometry(200, 200);
    const groundMaterial = new THREE.MeshStandardMaterial({
        color: 0x2a2a2a,
        roughness: 0.9,
        metalness: 0.1
    });
    const ground = new THREE.Mesh(groundGeometry, groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // Grid helper
    const gridHelper = new THREE.GridHelper(200, 20, 0x444444, 0x222222);
    scene.add(gridHelper);

    // Car body
    const carBodyGeometry = new THREE.BoxGeometry(2, 0.8, 4);
    const carBodyMaterial = new THREE.MeshStandardMaterial({ color: 0xff3333 });
    const carBody = new THREE.Mesh(carBodyGeometry, carBodyMaterial);
    carBody.position.y = 0.4;
    carBody.castShadow = true;
    carBody.receiveShadow = true;

    // Car group
    carMesh = new THREE.Group();
    carMesh.add(carBody);

    // Wheels
    const wheelGeometry = new THREE.CylinderGeometry(0.3, 0.3, 0.2, 16);
    const wheelMaterial = new THREE.MeshStandardMaterial({ color: 0x111111 });
    wheels = [];

    const wheelPositions = [
        { x: -0.7, z: 1.2 },
        { x: 0.7, z: 1.2 },
        { x: -0.7, z: -1.2 },
        { x: 0.7, z: -1.2 }
    ];

    wheelPositions.forEach(pos => {
        const wheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(pos.x, 0.3, pos.z);
        wheel.castShadow = true;
        carMesh.add(wheel);
        wheels.push(wheel);
    });

    carMesh.position.copy(state.car.position);
    scene.add(carMesh);

    // Smoke material
    smokeMaterial = new THREE.MeshBasicMaterial({
        color: 0x666666,
        transparent: true,
        opacity: 0.5
    });
}

// ============================================================================
// INPUT HANDLING
// ============================================================================

window.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    state.keys[key] = true;
});

window.addEventListener('keyup', (e) => {
    const key = e.key.toLowerCase();
    delete state.keys[key];
});

// ============================================================================
// MOVEMENT & DRIFT LOGIC
// ============================================================================

function updateMovement(dt) {
    const car = state.car;
    const keys = state.keys;

    // Forward/backward input
    let accelInput = 0;
    if (keys['w']) {
        accelInput = 1;
    } else if (keys['s']) {
        accelInput = -1;
    }

    // Steering input
    let steerInput = 0;
    if (keys['a']) {
        steerInput = -1;
    } else if (keys['d']) {
        steerInput = 1;
    }

    // Track steering hold time for progressive ramp-up
    if (keys['a']) {
        state.steeringHoldTime.a += dt;
    } else {
        state.steeringHoldTime.a = 0;
    }
    
    if (keys['d']) {
        state.steeringHoldTime.d += dt;
    } else {
        state.steeringHoldTime.d = 0;
    }
    
    // Clamp hold times to 1.5 seconds
    state.steeringHoldTime.a = Math.min(1.5, state.steeringHoldTime.a);
    state.steeringHoldTime.d = Math.min(1.5, state.steeringHoldTime.d);

    // Calculate forward direction from current yaw
    const forwardX = Math.sin(car.yaw);
    const forwardZ = Math.cos(car.yaw);

    // Apply acceleration (always using drift-appropriate acceleration)
    const accel = ACCELERATION * 0.7; // Slightly reduced for always-drifting feel
    const accelVec = new THREE.Vector3(forwardX * accel * accelInput, 0, forwardZ * accel * accelInput);

    // Apply braking (S key - light reverse/brake assist)
    if (keys['s'] && car.speed > 0.01) {
        const brakeVec = new THREE.Vector3(-car.velocity.x * BRAKE_FORCE, 0, -car.velocity.z * BRAKE_FORCE);
        car.velocity.add(brakeVec);
    }

    // Apply spacebar brake (gentle handbrake - adds drag but keeps drift control)
    if (keys[' '] && car.speed > 0.01) {
        car.velocity.multiplyScalar(0.95); // Gentle drag
    }

    // Update target yaw based on steering with progressive ramp-up
    // Speed-dependent: faster = wider turns
    // Calculate dynamic steering rate with exponential curve (1x → 3x over 1.5s)
    const activeHoldTime = keys['a'] ? state.steeringHoldTime.a : (keys['d'] ? state.steeringHoldTime.d : 0);
    const holdProgress = Math.min(1, activeHoldTime / 1.5);
    const exponentialProgress = Math.pow(holdProgress, 1.7); // Exponential curve for smoother buildup early, tighter at max
    const dynamicSteeringRate = DRIFT_STEERING_RATE * (1 + exponentialProgress * 2.0);
    
    const speedFactor = Math.max(0.3, 1.0 - car.speed * SPEED_TURN_SCALE);
    const turnAmount = steerInput * dynamicSteeringRate * speedFactor * (1 + car.speed * 0.5);

    if (Math.abs(steerInput) > 0.1) {
        // Smooth the turn amount application to prevent jerks
        car.targetYaw += turnAmount * (1 - Math.exp(-dt * 60));
    }

    // Smooth yaw interpolation (no instant turning)
    const yawDiff = car.targetYaw - car.yaw;
    // Normalize angle difference to [-PI, PI]
    let normalizedDiff = yawDiff;
    while (normalizedDiff > Math.PI) normalizedDiff -= Math.PI * 2;
    while (normalizedDiff < -Math.PI) normalizedDiff += Math.PI * 2;
    
    car.yaw += normalizedDiff * TURN_LERP;

    // Update velocity with acceleration
    // Formula: velocity = velocity * (1 - grip) + forwardVector * accel
    // Always using drift grip - velocity lags behind yaw for always-drifting feel
    const grip = DRIFT_VELOCITY_BLEND; // Always use drift blend
    
    if (car.speed > 0.01) {
        // Blend velocity direction toward forward direction based on grip
        const forwardVec = new THREE.Vector3(forwardX, 0, forwardZ);
        const velDir = car.velocity.clone().normalize();
        
        // Blend direction: (1 - grip) keeps current direction, grip pulls toward forward
        const blendedDir = velDir.clone().multiplyScalar(1 - grip)
            .add(forwardVec.multiplyScalar(grip))
            .normalize();
        
        // Apply blended direction while maintaining speed
        car.velocity.copy(blendedDir.multiplyScalar(car.speed));
    }
    
    // Add forward acceleration
    car.velocity.add(accelVec);

    // Apply friction (always using drift friction)
    const friction = DRIFT_FRICTION;
    car.velocity.multiplyScalar(friction);

    // Limit speed
    car.speed = car.velocity.length();
    if (car.speed > MAX_SPEED) {
        car.velocity.normalize().multiplyScalar(MAX_SPEED);
        car.speed = MAX_SPEED;
    }
}

function updateDrift(dt) {
    const car = state.car;
    const keys = state.keys;

    // Steering input for drift angle adjustment
    let steerInput = 0;
    if (keys['a']) {
        steerInput = -1;
    } else if (keys['d']) {
        steerInput = 1;
    }

    // Calculate actual drift angle from velocity vs yaw
    // This represents how much the car is sliding
    if (car.speed > 0.05) {
        const velAngle = Math.atan2(car.velocity.x, car.velocity.z);
        let actualDriftAngle = velAngle - car.yaw;
        // Normalize to [-PI, PI]
        while (actualDriftAngle > Math.PI) actualDriftAngle -= Math.PI * 2;
        while (actualDriftAngle < -Math.PI) actualDriftAngle += Math.PI * 2;
        
        // Smooth the drift angle (never fully snaps back to zero - keeps small inertial sway)
        const decayFactor = Math.abs(steerInput) > 0.1 ? 0.3 : DRIFT_ANGLE_DECAY;
        car.driftAngle = actualDriftAngle * (1 - decayFactor) + car.driftAngle * decayFactor;
        
        // Keep small minimum drift even when not steering (inertial sway)
        if (Math.abs(car.driftAngle) < 0.05 && Math.abs(steerInput) < 0.1) {
            car.driftAngle *= 0.98; // Very slow decay, never fully zero
        }
    } else {
        // Gradually reduce drift angle when stopped
        car.driftAngle *= DRIFT_ANGLE_DECAY;
    }

    // Calculate visual drift offset for car mesh rotation
    // Exaggerate the drift angle slightly for visual effect
    const yawDiff = car.targetYaw - car.yaw;
    let normalizedYawDiff = yawDiff;
    while (normalizedYawDiff > Math.PI) normalizedYawDiff -= Math.PI * 2;
    while (normalizedYawDiff < -Math.PI) normalizedYawDiff += Math.PI * 2;
    
    // Visual offset depends on turn strength and speed
    const turnStrength = Math.abs(normalizedYawDiff);
    const speedFactor = Math.min(car.speed / MAX_SPEED, 1.0);
    const visualOffsetTarget = normalizedYawDiff * 2.0 * speedFactor; // Increased exaggeration for more diagonal look
    
    // Smooth the visual offset to prevent snapping
    car.visualDriftOffset += (visualOffsetTarget - car.visualDriftOffset) * 0.25; // Slightly higher smoothing speed
    
    // Clamp visual offset to wider range (up to ~36° max)
    const maxVisualAngle = Math.PI / 5; // ~36 degrees
    car.visualDriftOffset = Math.max(-maxVisualAngle, Math.min(maxVisualAngle, car.visualDriftOffset));

    // Spawn smoke particles when turning/steering
    if (car.speed > 0.1 && (Math.abs(steerInput) > 0.1 || Math.abs(car.driftAngle) > 0.1)) {
        if (Math.random() < SMOKE_SPAWN_RATE) {
            spawnSmoke();
        }
    }
}

// ============================================================================
// CAMERA
// ============================================================================

function updateCamera(dt) {
    const car = state.car;

    // Calculate camera target position behind car
    const cameraOffsetX = -Math.sin(car.yaw) * CAMERA_DISTANCE;
    const cameraOffsetZ = -Math.cos(car.yaw) * CAMERA_DISTANCE;

    const targetX = car.position.x + cameraOffsetX;
    const targetZ = car.position.z + cameraOffsetZ;
    const targetY = car.position.y + CAMERA_HEIGHT;

    // Smooth camera follow
    camera.position.x += (targetX - camera.position.x) * CAMERA_FOLLOW_SPEED;
    camera.position.z += (targetZ - camera.position.z) * CAMERA_FOLLOW_SPEED;
    camera.position.y += (targetY - camera.position.y) * CAMERA_FOLLOW_SPEED;

    // Camera yaw lag - always trails slightly to emphasize drift direction
    const driftYawOffset = car.driftAngle * CAMERA_YAW_LAG;
    state.camera.targetYaw = car.yaw + driftYawOffset;

    // Look at car position (slightly ahead based on drift)
    const lookAtX = car.position.x + Math.sin(state.camera.targetYaw) * 2;
    const lookAtZ = car.position.z + Math.cos(state.camera.targetYaw) * 2;
    camera.lookAt(lookAtX, car.position.y + 1, lookAtZ);
}

// ============================================================================
// SMOKE PARTICLES
// ============================================================================

function spawnSmoke() {
    const car = state.car;
    const smokeGeometry = new THREE.SphereGeometry(0.15, 8, 8);
    const smoke = new THREE.Mesh(smokeGeometry, smokeMaterial.clone());

    // Position behind car, offset by drift angle
    const offsetX = -Math.sin(car.yaw) * 2.5;
    const offsetZ = -Math.cos(car.yaw) * 2.5;
    const sideOffsetX = Math.cos(car.yaw) * (Math.random() - 0.5) * 1.5;
    const sideOffsetZ = -Math.sin(car.yaw) * (Math.random() - 0.5) * 1.5;

    smoke.position.set(
        car.position.x + offsetX + sideOffsetX,
        0.2,
        car.position.z + offsetZ + sideOffsetZ
    );
    smoke.scale.set(0.3, 0.3, 0.3);

    scene.add(smoke);

    state.smokeParticles.push({
        mesh: smoke,
        life: 1.0,
        velocity: new THREE.Vector3(
            (Math.random() - 0.5) * 0.015,
            0.008 + Math.random() * 0.008,
            (Math.random() - 0.5) * 0.015
        )
    });
}

function updateSmoke(dt) {
    for (let i = state.smokeParticles.length - 1; i >= 0; i--) {
        const particle = state.smokeParticles[i];
        particle.life -= 0.015 * dt;

        if (particle.life <= 0) {
            scene.remove(particle.mesh);
            particle.mesh.geometry.dispose();
            particle.mesh.material.dispose();
            state.smokeParticles.splice(i, 1);
            continue;
        }

        particle.mesh.position.add(particle.velocity.clone().multiplyScalar(dt * 60));
        particle.mesh.material.opacity = particle.life * 0.5;
        particle.mesh.scale.multiplyScalar(1.01);
    }
}

// ============================================================================
// UI UPDATE
// ============================================================================

function updateUI() {
    const driftStatus = document.getElementById('drift-status');
    const speedDisplay = document.getElementById('speed-display');
    const angleDisplay = document.getElementById('angle-display');

    // Always drifting - show brake status instead
    const isBraking = state.keys[' '] || false;
    driftStatus.textContent = `Brake: ${isBraking ? 'ON' : 'OFF'}`;
    driftStatus.className = isBraking ? 'on' : '';

    speedDisplay.textContent = `Speed: ${state.car.speed.toFixed(2)}`;

    const angleDeg = (Math.abs(state.car.driftAngle) * 180 / Math.PI).toFixed(0);
    angleDisplay.textContent = `Angle: ${angleDeg}°`;
}

// ============================================================================
// MAIN UPDATE LOOP
// ============================================================================

function update() {
    const currentTime = performance.now();
    const dt = Math.min((currentTime - state.lastTime) / 1000, 0.033); // Cap at ~30fps min
    state.lastTime = currentTime;

    // Update movement
    updateMovement(dt);

    // Update drift
    updateDrift(dt);

    // Update position
    state.car.position.add(state.car.velocity.clone().multiplyScalar(dt * 60));

    // Update car mesh with visual drift offset
    carMesh.position.copy(state.car.position);
    carMesh.rotation.y = state.car.yaw + state.car.visualDriftOffset;

    // Update wheel rotation
    wheels.forEach(wheel => {
        wheel.rotation.x += state.car.speed * 4 * dt * 60;
    });

    // Update camera
    updateCamera(dt);

    // Update smoke
    updateSmoke(dt);

    // Update UI
    updateUI();
}

function animate() {
    requestAnimationFrame(animate);
    update();
    renderer.render(scene, camera);
}

// ============================================================================
// INITIALIZATION
// ============================================================================

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

initScene();
animate();
