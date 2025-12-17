import * as THREE from './three.module.js';

// ============================================================================
// GAME STATE & CONFIGURATION
// ============================================================================

const config = {
    // Movement
    maxSpeed: 0.3,
    acceleration: 0.015,
    reverseAcceleration: 0.01,
    friction: 0.95,
    driftFriction: 0.97,
    
    // Steering
    steeringSpeed: 0.03,
    driftSteeringMultiplier: 1.5,
    
    // Drift
    driftAccelerationMultiplier: 0.75, // Forward acceleration reduction during drift
    driftBurstStrength: 0.08, // Tap space burst strength
    driftAngleMax: 80,
    driftAngleDonutMin: 65,
    driftAngleDonutMax: 80,
    
    // Recovery
    recoverySpeedFast: 0.08, // For angles < 45°
    recoverySpeedSlow: 0.04, // For angles > 45°
    recoveryOvershootSmall: -10, // Overshoot angle for < 45°
    recoveryOvershootLarge: -25, // Overshoot angle for > 45°
    recoveryThreshold: 3, // Angle threshold to end recovery
    
    // Rotation scaling
    rotationSpeedLow: 0.05, // At low drift angles
    rotationSpeedHigh: 0.02, // At high drift angles
    
    // Visual
    driftVisualMultiplier: 2.0, // Visual rotation exaggeration
    donutSpeedDecay: 0.98, // Speed decay in donut mode
    
    // Camera
    cameraDistance: 8,
    cameraHeight: 3,
    cameraSmoothness: 0.1,
    donutCameraRadius: 12,
    donutCameraHeight: 5,
};

// Game state
const state = {
    // Input
    keys: {
        w: false,
        a: false,
        s: false,
        d: false,
        space: false,
    },
    spacePressed: false,
    spaceHeld: false,
    spaceHoldTime: 0,
    
    // Movement
    velocity: new THREE.Vector3(0, 0, 0),
    speed: 0,
    forward: new THREE.Vector3(0, 0, -1),
    
    // Drift
    driftAngle: 0, // Angle between car forward and velocity direction
    driftDirection: 0, // -1 for left, 1 for right, 0 for none
    isDrifting: false,
    isRecovering: false,
    recoveryTargetAngle: 0, // Camera forward angle when recovery started
    donutMode: false,
    
    // Car
    carPosition: new THREE.Vector3(0, 0, 0),
    carRotation: 0, // Y-axis rotation in radians
    carVisualRotation: 0, // Visual rotation with exaggeration
    
    // Camera
    cameraTarget: new THREE.Vector3(0, 0, 0),
    cameraPosition: new THREE.Vector3(0, 0, 0),
};

// ============================================================================
// THREE.JS SETUP
// ============================================================================

let scene, camera, renderer, car, ground, smokeSystem;
let wheels = [];

function initScene() {
    // Scene
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x87ceeb); // Sky blue
    scene.fog = new THREE.Fog(0x87ceeb, 50, 200);
    
    // Camera
    camera = new THREE.PerspectiveCamera(
        75,
        window.innerWidth / window.innerHeight,
        0.1,
        1000
    );
    
    // Renderer
    const canvas = document.getElementById('game-canvas');
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    
    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambientLight);
    
    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionalLight.position.set(10, 20, 10);
    directionalLight.castShadow = true;
    directionalLight.shadow.mapSize.width = 2048;
    directionalLight.shadow.mapSize.height = 2048;
    scene.add(directionalLight);
    
    // Ground
    const groundGeometry = new THREE.PlaneGeometry(500, 500);
    const groundMaterial = new THREE.MeshStandardMaterial({
        color: 0x444444,
        roughness: 0.8,
    });
    ground = new THREE.Mesh(groundGeometry, groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    
    // Lane lines (optional visual aid)
    for (let i = -200; i <= 200; i += 20) {
        const lineGeometry = new THREE.PlaneGeometry(0.2, 10);
        const lineMaterial = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            emissive: 0xffffff,
            emissiveIntensity: 0.2,
        });
        const line = new THREE.Mesh(lineGeometry, lineMaterial);
        line.rotation.x = -Math.PI / 2;
        line.position.set(i, 0.01, 0);
        scene.add(line);
    }
    
    // Car
    createCar();
    
    // Smoke particles
    createSmokeSystem();
    
    // Initial camera position
    updateCamera();
}

function createCar() {
    const carGroup = new THREE.Group();
    
    // Car body (box)
    const bodyGeometry = new THREE.BoxGeometry(2, 0.8, 4);
    const bodyMaterial = new THREE.MeshStandardMaterial({
        color: 0xff4444,
        roughness: 0.5,
    });
    const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
    body.position.y = 0.4;
    body.castShadow = true;
    carGroup.add(body);
    
    // Car roof (smaller box)
    const roofGeometry = new THREE.BoxGeometry(1.6, 0.6, 2);
    const roofMaterial = new THREE.MeshStandardMaterial({
        color: 0xcc3333,
        roughness: 0.5,
    });
    const roof = new THREE.Mesh(roofGeometry, roofMaterial);
    roof.position.set(0, 1.1, -0.3);
    roof.castShadow = true;
    carGroup.add(roof);
    
    // Wheels
    const wheelGeometry = new THREE.CylinderGeometry(0.4, 0.4, 0.3, 16);
    const wheelMaterial = new THREE.MeshStandardMaterial({
        color: 0x222222,
        roughness: 0.9,
    });
    
    const wheelPositions = [
        { x: -0.8, y: 0.4, z: 1.2 },  // Front left
        { x: 0.8, y: 0.4, z: 1.2 },   // Front right
        { x: -0.8, y: 0.4, z: -1.2 }, // Rear left
        { x: 0.8, y: 0.4, z: -1.2 },  // Rear right
    ];
    
    wheelPositions.forEach((pos) => {
        const wheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(pos.x, pos.y, pos.z);
        wheel.castShadow = true;
        carGroup.add(wheel);
        wheels.push(wheel);
    });
    
    car = carGroup;
    car.position.copy(state.carPosition);
    scene.add(car);
}

function createSmokeSystem() {
    const particleCount = 100;
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(particleCount * 3);
    const colors = new Float32Array(particleCount * 3);
    const sizes = new Float32Array(particleCount);
    
    for (let i = 0; i < particleCount; i++) {
        const i3 = i * 3;
        positions[i3] = 0;
        positions[i3 + 1] = 0;
        positions[i3 + 2] = 0;
        
        colors[i3] = 0.7;
        colors[i3 + 1] = 0.7;
        colors[i3 + 2] = 0.7;
        
        sizes[i] = Math.random() * 2 + 1;
    }
    
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
    
    const material = new THREE.PointsMaterial({
        size: 0.5,
        vertexColors: true,
        transparent: true,
        opacity: 0.6,
        blending: THREE.AdditiveBlending,
    });
    
    smokeSystem = new THREE.Points(geometry, material);
    scene.add(smokeSystem);
}

// ============================================================================
// INPUT HANDLING
// ============================================================================

function handleInput() {
    // Keyboard event listeners
    window.addEventListener('keydown', (e) => {
        const key = e.key.toLowerCase();
        if (key === 'w' || key === 'a' || key === 's' || key === 'd') {
            state.keys[key] = true;
        } else if (key === ' ') {
            e.preventDefault();
            if (!state.spaceHeld) {
                state.spacePressed = true;
            }
            state.keys.space = true;
            state.spaceHeld = true;
        }
    });
    
    window.addEventListener('keyup', (e) => {
        const key = e.key.toLowerCase();
        if (key === 'w' || key === 'a' || key === 's' || key === 'd') {
            state.keys[key] = false;
        } else if (key === ' ') {
            e.preventDefault();
            state.keys.space = false;
            state.spaceHeld = false;
            state.spaceHoldTime = 0;
        }
    });
    
    // Window resize
    window.addEventListener('resize', () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    });
}

// ============================================================================
// DRIFT PHYSICS
// ============================================================================

function updateDrift(deltaTime) {
    const dt = deltaTime * 60; // Normalize to 60fps
    
    // Determine drift direction from steering input
    let steeringInput = 0;
    if (state.keys.a) steeringInput -= 1;
    if (state.keys.d) steeringInput += 1;
    
    // Calculate current drift angle
    if (state.velocity.length() > 0.01) {
        const velocityDir = state.velocity.clone().normalize();
        const carForward = new THREE.Vector3(
            Math.sin(state.carRotation),
            0,
            -Math.cos(state.carRotation)
        );
        
        const dot = carForward.dot(velocityDir);
        const cross = carForward.cross(velocityDir);
        const angleRad = Math.acos(Math.max(-1, Math.min(1, dot)));
        state.driftAngle = (cross.y >= 0 ? 1 : -1) * angleRad * (180 / Math.PI);
        
        // Determine drift direction
        if (Math.abs(state.driftAngle) > 1) {
            state.driftDirection = state.driftAngle > 0 ? 1 : -1;
        }
    } else {
        state.driftAngle = 0;
        state.driftDirection = 0;
    }
    
    // Handle space key (drift control)
    if (state.keys.space) {
        state.spaceHoldTime += deltaTime;
        
        // Tap detection (press and release quickly)
        if (state.spacePressed && state.spaceHoldTime < 0.15) {
            // Burst drift
            const burstDirection = steeringInput !== 0 ? steeringInput : state.driftDirection;
            if (burstDirection !== 0) {
                state.driftAngle += burstDirection * config.driftBurstStrength * 10;
                state.driftAngle = Math.max(-config.driftAngleMax, Math.min(config.driftAngleMax, state.driftAngle));
            }
            state.spacePressed = false;
        }
        
        // Holding space - enter drift mode
        if (state.spaceHoldTime > 0.15 && (steeringInput !== 0 || Math.abs(state.driftAngle) > 5)) {
            state.isDrifting = true;
            state.isRecovering = false;
            
            // Adjust drift angle based on steering
            if (steeringInput !== 0) {
                const targetAngle = steeringInput * config.driftAngleMax;
                const currentAngle = Math.abs(state.driftAngle);
                const targetAbs = Math.abs(targetAngle);
                
                // Smoothly adjust toward target angle
                const angleChange = steeringInput * config.driftSteeringMultiplier * dt * 0.5;
                state.driftAngle += angleChange;
                
                // Clamp to max
                state.driftAngle = Math.max(-config.driftAngleMax, Math.min(config.driftAngleMax, state.driftAngle));
            }
            
            // Check for donut mode
            const absAngle = Math.abs(state.driftAngle);
            if (absAngle >= config.driftAngleDonutMin && absAngle <= config.driftAngleDonutMax) {
                state.donutMode = true;
            } else {
                state.donutMode = false;
            }
        }
    } else {
        // Space released - start recovery
        if (state.isDrifting || Math.abs(state.driftAngle) > 3) {
            state.isDrifting = false;
            state.isRecovering = true;
            state.donutMode = false;
            
            // Recovery will align car to camera direction (calculated each frame)
        }
        
        state.spacePressed = false;
        state.spaceHoldTime = 0;
    }
    
    // Recovery logic
    if (state.isRecovering && !state.keys.space) {
        // Get camera forward direction (the target direction)
        const cameraForward = new THREE.Vector3();
        camera.getWorldDirection(cameraForward);
        cameraForward.y = 0;
        cameraForward.normalize();
        
        // Calculate target rotation (angle for car to face camera forward)
        const targetRotation = Math.atan2(cameraForward.x, -cameraForward.z);
        
        // Calculate current car forward
        const carForward = new THREE.Vector3(
            Math.sin(state.carRotation),
            0,
            -Math.cos(state.carRotation)
        );
        
        // Calculate angle difference
        let angleDiff = targetRotation - state.carRotation;
        
        // Normalize angle difference to [-PI, PI]
        while (angleDiff > Math.PI) angleDiff -= 2 * Math.PI;
        while (angleDiff < -Math.PI) angleDiff += 2 * Math.PI;
        
        // Determine recovery speed based on current drift angle
        const absDriftAngle = Math.abs(state.driftAngle);
        const recoverySpeed = absDriftAngle < 45 ? config.recoverySpeedFast : config.recoverySpeedSlow;
        
        // Apply overshoot logic
        const absAngleDiff = Math.abs(angleDiff);
        if (absAngleDiff < 0.2) { // Close to target
            if (absDriftAngle < 45) {
                // Small overshoot
                const overshoot = (state.driftAngle < 0 ? 1 : -1) * config.recoveryOvershootSmall * Math.PI / 180;
                angleDiff += overshoot;
            } else {
                // Large overshoot
                const overshoot = (state.driftAngle < 0 ? 1 : -1) * config.recoveryOvershootLarge * Math.PI / 180;
                angleDiff += overshoot;
            }
        }
        
        // Rotate car toward target
        state.carRotation += angleDiff * recoverySpeed * dt;
        
        // Normalize rotation
        while (state.carRotation > Math.PI) state.carRotation -= 2 * Math.PI;
        while (state.carRotation < -Math.PI) state.carRotation += 2 * Math.PI;
        
        // End recovery when drift angle is small enough
        if (Math.abs(state.driftAngle) < config.recoveryThreshold) {
            state.driftAngle = 0;
            state.isRecovering = false;
        }
    }
}

// ============================================================================
// MOVEMENT PHYSICS
// ============================================================================

function updateMovement(deltaTime) {
    const dt = deltaTime * 60; // Normalize to 60fps
    
    // Calculate car forward direction
    state.forward.set(
        Math.sin(state.carRotation),
        0,
        -Math.cos(state.carRotation)
    );
    
    // Acceleration input
    let acceleration = 0;
    if (state.keys.w) {
        acceleration = config.acceleration;
        if (state.isDrifting) {
            acceleration *= config.driftAccelerationMultiplier;
        }
    } else if (state.keys.s) {
        acceleration = -config.reverseAcceleration;
    }
    
    // Apply acceleration in car's forward direction
    if (acceleration !== 0) {
        state.velocity.add(state.forward.clone().multiplyScalar(acceleration * dt));
    }
    
    // Friction
    const friction = state.isDrifting ? config.driftFriction : config.friction;
    state.velocity.multiplyScalar(Math.pow(friction, dt));
    
    // Donut mode speed decay
    if (state.donutMode) {
        state.velocity.multiplyScalar(Math.pow(config.donutSpeedDecay, dt));
    }
    
    // Steering (only when not in recovery)
    if (!state.isRecovering) {
        let steeringInput = 0;
        if (state.keys.a) steeringInput -= 1;
        if (state.keys.d) steeringInput += 1;
        
        if (steeringInput !== 0 && state.velocity.length() > 0.01) {
            // Rotation speed scales with drift angle
            const absAngle = Math.abs(state.driftAngle);
            const rotationSpeed = THREE.MathUtils.lerp(
                config.rotationSpeedLow,
                config.rotationSpeedHigh,
                Math.min(absAngle / config.driftAngleMax, 1)
            );
            
            const steeringMultiplier = state.isDrifting ? config.driftSteeringMultiplier : 1;
            state.carRotation += steeringInput * rotationSpeed * steeringMultiplier * dt;
        }
    }
    
    // Update position
    state.carPosition.add(state.velocity.clone().multiplyScalar(dt));
    
    // Update speed
    state.speed = state.velocity.length();
    
    // Update car visual rotation (with exaggeration)
    state.carVisualRotation = state.carRotation + (state.driftAngle * Math.PI / 180) * config.driftVisualMultiplier;
    
    // Update car mesh
    car.position.copy(state.carPosition);
    car.rotation.y = state.carVisualRotation;
    
    // Rotate wheels slightly based on steering
    const steeringInput = (state.keys.a ? -1 : 0) + (state.keys.d ? 1 : 0);
    wheels.forEach((wheel, index) => {
        if (index < 2) { // Front wheels
            wheel.rotation.y = steeringInput * 0.3;
        }
        // Rotate wheels based on speed
        wheel.rotation.x += state.speed * 5 * dt;
    });
    
    // Update smoke particles
    updateSmoke(deltaTime);
}

function updateSmoke(deltaTime) {
    const absAngle = Math.abs(state.driftAngle);
    const smokeIntensity = Math.min(absAngle / config.driftAngleMax, 1);
    
    if (smokeIntensity > 0.1 && state.speed > 0.05) {
        const positions = smokeSystem.geometry.attributes.position.array;
        const colors = smokeSystem.geometry.attributes.color.array;
        
        // Spawn particles near rear wheels
        for (let i = 0; i < positions.length; i += 3) {
            if (Math.random() < smokeIntensity * 0.1) {
                // Position near rear wheels
                const wheelOffset = (Math.random() > 0.5 ? -0.8 : 0.8);
                positions[i] = state.carPosition.x + wheelOffset;
                positions[i + 1] = state.carPosition.y + 0.2 + Math.random() * 0.5;
                positions[i + 2] = state.carPosition.z - 1.5 + (Math.random() - 0.5) * 0.5;
                
                // Color based on intensity
                const gray = 0.5 + smokeIntensity * 0.3;
                colors[i] = gray;
                colors[i + 1] = gray;
                colors[i + 2] = gray;
            } else {
                // Move existing particles
                positions[i + 1] += 0.02 * deltaTime * 60;
                positions[i] += (Math.random() - 0.5) * 0.01 * deltaTime * 60;
                positions[i + 2] += (Math.random() - 0.5) * 0.01 * deltaTime * 60;
                
                // Fade out
                colors[i] *= 0.98;
                colors[i + 1] *= 0.98;
                colors[i + 2] *= 0.98;
            }
        }
        
        smokeSystem.geometry.attributes.position.needsUpdate = true;
        smokeSystem.geometry.attributes.color.needsUpdate = true;
    }
}

// ============================================================================
// CAMERA SYSTEM
// ============================================================================

function updateCamera() {
    if (state.donutMode) {
        // Orbit camera for donut mode
        const angle = Date.now() * 0.001;
        const radius = config.donutCameraRadius;
        camera.position.set(
            state.carPosition.x + Math.cos(angle) * radius,
            state.carPosition.y + config.donutCameraHeight,
            state.carPosition.z + Math.sin(angle) * radius
        );
        camera.lookAt(state.carPosition);
    } else {
        // Chase camera
        const carForward = new THREE.Vector3(
            Math.sin(state.carRotation),
            0,
            -Math.cos(state.carRotation)
        );
        
        const targetPosition = state.carPosition.clone()
            .sub(carForward.clone().multiplyScalar(config.cameraDistance))
            .add(new THREE.Vector3(0, config.cameraHeight, 0));
        
        // Smooth camera movement
        state.cameraPosition.lerp(targetPosition, config.cameraSmoothness);
        camera.position.copy(state.cameraPosition);
        
        // Look at car
        state.cameraTarget.lerp(state.carPosition, config.cameraSmoothness);
        camera.lookAt(state.cameraTarget);
    }
}

// ============================================================================
// UI UPDATES
// ============================================================================

function updateUI() {
    // Drift status
    const driftStatusEl = document.getElementById('drift-status');
    if (state.isDrifting || state.donutMode) {
        driftStatusEl.textContent = state.donutMode ? 'Drift: DONUT MODE' : 'Drift: ON';
        driftStatusEl.className = 'drift-on';
    } else {
        driftStatusEl.textContent = 'Drift: OFF';
        driftStatusEl.className = '';
    }
    
    // Drift angle
    document.getElementById('drift-angle').textContent = `Angle: ${Math.abs(state.driftAngle).toFixed(1)}°`;
    
    // Speed
    document.getElementById('speed').textContent = `Speed: ${(state.speed * 100).toFixed(0)}`;
    
    // Drift bar
    const driftBar = document.getElementById('drift-bar');
    const absAngle = Math.abs(state.driftAngle);
    const normalizedAngle = Math.min(absAngle / config.driftAngleMax, 1);
    const barWidth = normalizedAngle * 200; // Half of 400px container
    
    driftBar.style.width = `${barWidth}px`;
    
    if (state.driftAngle < 0) {
        driftBar.className = 'left';
    } else if (state.driftAngle > 0) {
        driftBar.className = 'right';
    } else {
        driftBar.className = '';
        driftBar.style.width = '0px';
    }
}

// ============================================================================
// MAIN RENDER LOOP
// ============================================================================

let lastTime = 0;

function renderLoop(currentTime) {
    const deltaTime = (currentTime - lastTime) / 1000;
    lastTime = currentTime;
    
    // Clamp deltaTime to prevent large jumps
    const clampedDelta = Math.min(deltaTime, 0.033); // Max 30fps equivalent
    
    // Update systems
    updateDrift(clampedDelta);
    updateMovement(clampedDelta);
    updateCamera();
    updateUI();
    
    // Render
    renderer.render(scene, camera);
    
    requestAnimationFrame(renderLoop);
}

// ============================================================================
// INITIALIZATION
// ============================================================================

function init() {
    initScene();
    handleInput();
    renderLoop(0);
}

// Start the game
init();
