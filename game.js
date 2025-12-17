import * as THREE from './three.module.js';

// --- Configuration & Tuning ---
const CONFIG = {
    acceleration: 40.0,
    reverseAcceleration: 20.0,
    maxSpeed: 60.0,
    friction: 0.98, // Air resistance/rolling resistance
    turnSpeed: 2.5, // Radians per second
    driftTurnSpeedMult: 1.5, // Faster turning when drifting
    driftGrip: 0.96, // Velocity decay when sideways
    normalGrip: 0.1, // Factor to pull velocity towards forward (0.1 = slow correction, 1.0 = instant)
    
    // Drift specific
    driftAccelFactor: 0.75, // Reduced acceleration when holding space
    driftRecoverySpeedLow: 3.0, // Recovery speed for low angles
    driftRecoverySpeedHigh: 1.0, // Recovery speed for high angles
    
    // Angles (in degrees for easy reading, converted to radians in code)
    angleDiagonalMin: 0,
    angleDiagonalMax: 65,
    angleDonutMin: 65,
    angleDonutMax: 80,
    angleSpinOut: 80,
    
    cameraDistance: 12,
    cameraHeight: 5,
    cameraLerp: 0.1, // Smoothness
};

// --- Global State ---
const state = {
    // Input
    keys: {
        w: false, s: false, a: false, d: false, space: false
    },
    
    // Car Physics
    position: new THREE.Vector3(0, 0, 0),
    velocity: new THREE.Vector3(0, 0, 0),
    heading: 0, // Car facing angle in radians (Y-axis rotation)
    speed: 0,
    
    // Drift State
    driftAngle: 0, // Degrees, unsigned
    driftDirection: 0, // -1 (right drift/left turn input), 1 (left drift/right turn input) - relative to car
    isDrifting: false,
    isDonutMode: false,
    isSpinningOut: false,
    spinOutTimer: 0,
    
    // Camera
    cameraAngle: 0, // Orbit angle for donut mode
    
    // Time
    lastTime: 0
};

// --- Scene Globals ---
let scene, camera, renderer;
let carContainer, carBody, carWheels = [];
let ground;
let smokeParticles = [];

// --- Initialization ---

function init() {
    initScene();
    initCar();
    initInput();
    
    // Start Loop
    requestAnimationFrame(renderLoop);
}

function initScene() {
    // Renderer
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    document.getElementById('canvas-container').appendChild(renderer.domElement);

    // Scene
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x87CEEB); // Sky blue
    scene.fog = new THREE.Fog(0x87CEEB, 20, 100);

    // Camera
    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(0, CONFIG.cameraHeight, -CONFIG.cameraDistance);
    
    // Lights
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
    dirLight.position.set(10, 20, 10);
    dirLight.castShadow = true;
    dirLight.shadow.camera.top = 20;
    dirLight.shadow.camera.bottom = -20;
    dirLight.shadow.camera.left = -20;
    dirLight.shadow.camera.right = 20;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    scene.add(dirLight);

    // Ground
    const groundGeometry = new THREE.PlaneGeometry(500, 500);
    const groundMaterial = new THREE.MeshStandardMaterial({ 
        color: 0x333333,
        roughness: 0.8,
    });
    ground = new THREE.Mesh(groundGeometry, groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // Grid Helper (faint lines)
    const gridHelper = new THREE.GridHelper(500, 50, 0x555555, 0x444444);
    scene.add(gridHelper);
    
    // Window Resize
    window.addEventListener('resize', () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    });
}

function initCar() {
    carContainer = new THREE.Group();
    scene.add(carContainer);

    // Car Body (Box)
    const bodyGeo = new THREE.BoxGeometry(1.8, 0.8, 4.0);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe74c3c }); // Red
    carBody = new THREE.Mesh(bodyGeo, bodyMat);
    carBody.position.y = 0.6;
    carBody.castShadow = true;
    carContainer.add(carBody);
    
    // Cabin
    const cabinGeo = new THREE.BoxGeometry(1.6, 0.5, 2.0);
    const cabinMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
    const cabin = new THREE.Mesh(cabinGeo, cabinMat);
    cabin.position.y = 1.0;
    cabin.position.z = -0.2;
    cabin.castShadow = true;
    carContainer.add(cabin);

    // Wheels
    const wheelGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.3, 16);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111111 });
    
    const positions = [
        { x: -1, y: 0.35, z: 1.2 },  // FL
        { x: 1, y: 0.35, z: 1.2 },   // FR
        { x: -1, y: 0.35, z: -1.2 }, // RL
        { x: 1, y: 0.35, z: -1.2 }   // RR
    ];

    positions.forEach((pos, i) => {
        const wheel = new THREE.Mesh(wheelGeo, wheelMat);
        wheel.position.set(pos.x, pos.y, pos.z);
        wheel.rotation.z = Math.PI / 2; // Cylinder default is upright
        wheel.castShadow = true;
        carContainer.add(wheel);
        carWheels.push(wheel);
    });
}

function initInput() {
    window.addEventListener('keydown', (e) => {
        const key = e.key.toLowerCase();
        if (state.keys.hasOwnProperty(key)) state.keys[key] = true;
        if (e.code === 'Space') state.keys.space = true;
    });

    window.addEventListener('keyup', (e) => {
        const key = e.key.toLowerCase();
        if (state.keys.hasOwnProperty(key)) state.keys[key] = false;
        if (e.code === 'Space') state.keys.space = false;
    });
}

// --- Logic ---

function handleInput(dt) {
    // Calculate input direction
    let throttle = 0;
    if (state.keys.w) throttle += 1;
    if (state.keys.s) throttle -= 1;

    let steer = 0;
    if (state.keys.a) steer += 1;
    if (state.keys.d) steer -= 1;
    
    return { throttle, steer };
}

function updatePhysics(dt) {
    if (dt > 0.1) dt = 0.1; // Cap delta time to prevent physics explosions

    const input = handleInput(dt);
    
    // 1. Acceleration
    // Drifting reduces acceleration
    let accelForce = input.throttle * (state.keys.space ? CONFIG.acceleration * CONFIG.driftAccelFactor : CONFIG.acceleration);
    
    // Reverse is weaker
    if (input.throttle < 0) accelForce = input.throttle * CONFIG.reverseAcceleration;

    // Apply force to velocity (in local forward direction relative to car heading)
    // Actually, simple car physics: force applies in direction of wheels, but for drift we simplify:
    // Force applies in direction the car is facing (rear wheel drive pushing forward)
    const forwardX = Math.sin(state.heading);
    const forwardZ = Math.cos(state.heading);

    state.velocity.x += forwardX * accelForce * dt;
    state.velocity.z += forwardZ * accelForce * dt;

    // 2. Drag / Friction
    state.velocity.multiplyScalar(CONFIG.friction);

    // 3. Turning (Yaw)
    // Turning capability depends on speed (cannot turn if not moving)
    // But in drift, you can rotate more freely
    const speed = state.velocity.length();
    state.speed = speed;
    
    let turnRate = input.steer * CONFIG.turnSpeed;
    
    // If drifting (holding space), allow sharper rotation
    if (state.keys.space) {
        turnRate *= CONFIG.driftTurnSpeedMult;
    }
    
    // Invert steering in reverse? Standard games do.
    const isReversing = Math.abs(state.driftAngle) < 90 && speed > 0.1 && (state.velocity.dot(new THREE.Vector3(forwardX, 0, forwardZ)) < 0);
    if (isReversing && !state.keys.space) {
        turnRate *= -1;
    }

    // Apply rotation
    // Only turn if moving reasonably fast, or if spinning tires (gas + space)
    if (speed > 1.0 || (state.keys.space && Math.abs(input.throttle) > 0)) {
        state.heading += turnRate * dt;
    }

    // 4. Drift Physics (Grip vs Slide)
    
    // Calculate Drift Angle
    // Angle between Velocity Vector and Heading Vector
    // Velocity direction
    const velDir = state.velocity.clone().normalize();
    // Heading direction
    const headDir = new THREE.Vector3(Math.sin(state.heading), 0, Math.cos(state.heading));
    
    // Signed angle
    // Cross product y component tells us if velocity is to the left or right of heading
    const crossY = (headDir.z * velDir.x) - (headDir.x * velDir.z); 
    // Dot product
    const dot = headDir.dot(velDir);
    
    // Angle in radians
    let angleRad = Math.acos(Math.max(-1, Math.min(1, dot)));
    let angleDeg = angleRad * (180 / Math.PI);
    
    // Determine sign: if crossY > 0, velocity is left of heading.
    // If we steer Left (steer > 0), we want the car to rotate Left.
    // Drift Angle: if car rotates Left (heading increases), but velocity stays straight, 
    // the "drift angle" increases.
    
    // We want drift angle relative to car. 
    // If I'm traveling North, and I face North-East, I'm drifting Left.
    // Angle is positive.
    
    state.driftAngle = angleDeg;
    state.driftDirection = crossY > 0 ? -1 : 1; // 1 = velocity is right of heading (drifting left?), wait
    // Actually, let's just use raw angleDeg for magnitude and crossY for side.
    
    // Update Drift State flags
    if (state.keys.space && speed > 5.0) {
        state.isDrifting = true;
    } else if (angleDeg < 5.0 && !state.keys.space) {
        state.isDrifting = false;
    }
    
    // Donut Mode
    state.isDonutMode = false;
    if (state.keys.space && angleDeg >= CONFIG.angleDonutMin && angleDeg <= CONFIG.angleDonutMax) {
        state.isDonutMode = true;
    }
    
    // Spin Out
    if (angleDeg > CONFIG.angleSpinOut) {
        state.isSpinningOut = true;
    }
    if (state.isSpinningOut) {
        if (angleDeg < 45) state.isSpinningOut = false; // Recovered
    }

    // 5. Recovery & Alignment
    // If space is NOT held, we want to align velocity to heading (grip) 
    // OR align heading to velocity (recovery).
    // The spec says: "When Space is released: The car gradually recovers to a new 'straight' direction. This new forward (0°) direction must match the current camera’s facing direction."
    
    if (!state.keys.space) {
        // Recovery Mode
        
        // Target heading: Camera direction (projected on XZ)
        const camDir = new THREE.Vector3();
        camera.getWorldDirection(camDir);
        camDir.y = 0;
        camDir.normalize();
        
        const targetHeading = Math.atan2(camDir.x, camDir.z); // Radians
        
        // Shortest angular distance
        let deltaAngle = targetHeading - state.heading;
        // Normalize to -PI to PI
        while (deltaAngle > Math.PI) deltaAngle -= Math.PI * 2;
        while (deltaAngle < -Math.PI) deltaAngle += Math.PI * 2;
        
        // Apply recovery rotation
        // Speed depends on previous angle (we approximate by current angle)
        let recoveryRate = (angleDeg < 45) ? CONFIG.driftRecoverySpeedLow : CONFIG.driftRecoverySpeedHigh;
        
        // Only recover if moving
        if (speed > 2.0) {
             // Smoothly interpolate heading towards targetHeading
             // Simple lerp-like approach for angle
             if (Math.abs(deltaAngle) > 0.05) {
                 state.heading += deltaAngle * recoveryRate * dt;
             }
             
             // Also pull velocity towards the new heading (Grip)
             // We blend velocity vector towards heading vector
             const newVel = state.velocity.clone();
             const headingVec = new THREE.Vector3(Math.sin(state.heading), 0, Math.cos(state.heading));
             
             // Project velocity onto heading (traction)
             const speedMag = state.velocity.length();
             // Lerp direction
             newVel.lerp(headingVec.multiplyScalar(speedMag), 2.0 * dt);
             state.velocity.copy(newVel);
        }
    } else {
        // While Drifting (Space Held)
        // Physics is momentum based. Velocity direction changes slowly (low grip).
        // We slightly nudge velocity towards heading (you still have some control)
        const headingVec = new THREE.Vector3(Math.sin(state.heading), 0, Math.cos(state.heading));
        const speedMag = state.velocity.length();
        
        // Small amount of grip
        const gripFactor = 0.2 * dt;
        state.velocity.lerp(headingVec.multiplyScalar(speedMag), gripFactor);
    }

    // 6. Update Position
    state.position.add(state.velocity.clone().multiplyScalar(dt));
    
    // Update Car Mesh
    carContainer.position.copy(state.position);
    carContainer.rotation.y = state.heading;
    
    // Visuals: Body Roll/Drift Swing
    // "Car rear swings visually exaggerated — multiply drift angle by ≈2.0 for rotation offset."
    // We can rotate the carBody local object
    const visualDriftAngle = angleRad * (crossY > 0 ? 1 : -1);
    
    // Yaw Exaggeration
    // carContainer is at 'state.heading'.
    // We want the visual body to be at 'state.heading + visualDriftAngle * (factor - 1)'?
    // User said "rotation offset" is driftAngle * 2.0.
    // Let's interpret as adding the drift angle again to the body rotation.
    carBody.rotation.y = visualDriftAngle * 1.0;

    // Body Roll (Tilt)
    carBody.rotation.z = (crossY > 0 ? 1 : -1) * (angleDeg / 90) * 0.15; // Body roll
    
    // Update Wheels
    // Front wheels turn
    const frontWheelAngle = input.steer * 0.5;
    carWheels[0].rotation.y = frontWheelAngle; // FL
    carWheels[1].rotation.y = frontWheelAngle; // FR
    
    // Wheel spin
    const spinSpeed = speed * dt * 2.0;
    carWheels.forEach(w => w.rotation.x += spinSpeed);
}

function updateCamera(dt) {
    if (!carContainer) return;

    // Spec: "Donut mode: camera orbits smoothly around the car at a fixed radius"
    // "Default: third-person chase camera"
    
    let targetPos = new THREE.Vector3();
    let targetLookAt = carContainer.position.clone();
    
    if (state.isDonutMode) {
        // Orbit
        state.cameraAngle += dt * 0.5;
        const offsetX = Math.sin(state.cameraAngle) * CONFIG.cameraDistance;
        const offsetZ = Math.cos(state.cameraAngle) * CONFIG.cameraDistance;
        targetPos.set(
            state.position.x + offsetX,
            state.position.y + CONFIG.cameraHeight,
            state.position.z + offsetZ
        );
    } else {
        // Chase
        // Calculate "ideal" position behind car. 
        // But spec says: "During recovery, car aligns to camera direction".
        // This implies the camera doesn't strictly follow the car's heading during drift?
        // Or it means the camera stays somewhat behind the VELOCITY vector?
        // Let's place camera behind the car's VELOCITY if drifting, or HEADING if driving straight.
        
        let backDir;
        if (state.speed > 5) {
             // Use velocity direction for smoother camera during drift
             backDir = state.velocity.clone().normalize().negate();
        } else {
             // Use car heading
             backDir = new THREE.Vector3(-Math.sin(state.heading), 0, -Math.cos(state.heading));
        }
        
        targetPos.copy(state.position).add(backDir.multiplyScalar(CONFIG.cameraDistance));
        targetPos.y += CONFIG.cameraHeight;
        
        // Reset orbit angle to match current
        state.cameraAngle = Math.atan2(backDir.x, backDir.z);
    }

    // Smooth Lerp
    camera.position.lerp(targetPos, CONFIG.cameraLerp);
    camera.lookAt(targetLookAt);
}

function updateVisuals(dt) {
    // Smoke
    if (state.isDrifting || (state.keys.space && Math.abs(state.keys.w))) { // Drifting or burnout
        spawnSmoke();
    }
    
    // Update existing particles
    for (let i = smokeParticles.length - 1; i >= 0; i--) {
        const p = smokeParticles[i];
        p.life -= dt;
        p.mesh.position.add(p.velocity.clone().multiplyScalar(dt));
        p.mesh.scale.multiplyScalar(1.0 + dt); // Expand
        p.mesh.material.opacity = p.life / 1.0;
        
        if (p.life <= 0) {
            scene.remove(p.mesh);
            smokeParticles.splice(i, 1);
        }
    }
    
    // UI Updates
    document.getElementById('drift-status').innerText = `Drift: ${state.isDrifting ? 'ON' : 'OFF'}`;
    document.getElementById('drift-status').className = `stat-line ${state.isDonutMode ? 'donut' : (state.isDrifting ? 'active' : '')}`;
    
    document.getElementById('angle-display').innerText = `Angle: ${Math.round(state.driftAngle)}°`;
    document.getElementById('speed-display').innerText = `Speed: ${Math.round(state.speed * 2)} km/h`; // Fake units
    
    // Drift Bar
    const barFill = document.getElementById('drift-bar-fill');
    const driftPercent = Math.min(state.driftAngle / 90, 1.0); // 0 to 1
    const width = driftPercent * 200; // 0 to 200px (half bar)
    
    barFill.style.width = `${width}px`;
    
    // Color
    let color = '#00ff00';
    if (state.driftAngle > 45) color = '#ffff00';
    if (state.driftAngle > 80) color = '#ff0000';
    barFill.style.backgroundColor = color;
    
    // Position (Left or Right)
    // driftDirection: -1 or 1?
    // We need to know which side.
    // crossY in physics loop determined side.
    // Let's recalculate simply
    const velDir = state.velocity.clone().normalize();
    const headDir = new THREE.Vector3(Math.sin(state.heading), 0, Math.cos(state.heading));
    const crossY = (headDir.z * velDir.x) - (headDir.x * velDir.z);
    
    // If crossY > 0, drift is to the Left visually?
    if (crossY > 0) {
        // Right side of bar (Left Drift)
        barFill.style.left = '50%';
        barFill.style.right = 'auto';
    } else {
        // Left side of bar (Right Drift)
        barFill.style.left = 'auto';
        barFill.style.right = '50%';
        // Note: CSS right: 50% puts the right edge at center.
        // But we are setting width.
        // We need to position it such that it grows outwards.
        // Actually, easier to use transform.
    }
    
    // Simplification for bar:
    // Just center it at 50%, and use translate to shift it
    barFill.style.left = '50%';
    barFill.style.right = 'auto';
    if (crossY < 0) {
        barFill.style.transform = `translateX(-100%)`; // Grow left
    } else {
        barFill.style.transform = `translateX(0)`; // Grow right
    }
}

function spawnSmoke() {
    // Spawn at rear wheels
    // Car position + Offset relative to rotation
    // Rear wheels are at roughly z = -1.2 relative to car center
    
    const offset = new THREE.Vector3(0, 0, -1.2);
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), state.heading);
    const spawnPos = state.position.clone().add(offset);
    
    // Random spread
    spawnPos.x += (Math.random() - 0.5) * 1.0;
    spawnPos.z += (Math.random() - 0.5) * 1.0;
    
    const geo = new THREE.BoxGeometry(0.3, 0.3, 0.3);
    const mat = new THREE.MeshBasicMaterial({ color: 0xdddddd, transparent: true, opacity: 0.8 });
    const mesh = new THREE.Mesh(geo, mat);
    
    mesh.position.copy(spawnPos);
    mesh.position.y = 0.2;
    mesh.rotation.set(Math.random()*Math.PI, Math.random()*Math.PI, Math.random()*Math.PI);
    
    scene.add(mesh);
    
    smokeParticles.push({
        mesh: mesh,
        life: 1.0, // seconds
        velocity: new THREE.Vector3(0, 0.5, 0) // rise up
    });
}

function renderLoop(time) {
    requestAnimationFrame(renderLoop);
    
    const dt = (time - state.lastTime) / 1000;
    state.lastTime = time;
    
    if (isNaN(dt) || dt > 1.0) return; // Skip first frame or lag spikes

    updatePhysics(dt);
    updateCamera(dt);
    updateVisuals(dt);
    
    renderer.render(scene, camera);
}

// Start
init();
