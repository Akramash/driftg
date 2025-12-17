/**
 * Drift Demo - Three.js
 * A complete drift-driving demo with realistic drift physics
 * 
 * Controls:
 * - W: Accelerate forward
 * - S: Reverse
 * - A/D: Steering
 * - SPACE: Drift (hold for continuous drift, tap for drift bursts)
 */

// ============================================================================
// GLOBAL STATE
// ============================================================================

// Three.js core objects
let scene, camera, renderer;

// Game objects
let car, carGroup;
let wheels = [];
let smokeParticles = [];
let ground;

// Input state
const keys = {
    w: false,
    s: false,
    a: false,
    d: false,
    space: false,
    spaceTapped: false, // For detecting taps vs holds
    spaceJustPressed: false
};

// Physics state
const physics = {
    // Position and movement
    position: { x: 0, z: 0 },
    velocity: { x: 0, z: 0 },
    speed: 0,
    
    // Rotation
    carRotation: 0,          // Visual car rotation
    travelDirection: 0,       // Direction of actual movement
    targetRotation: 0,        // For smooth interpolation
    
    // Drift mechanics
    driftAngle: 0,            // Current drift angle (degrees)
    driftDirection: 0,        // -1 for left, 1 for right, 0 for none
    isDrifting: false,
    isInDonut: false,
    driftIntensity: 0,        // 0-1 scale for visual effects
    
    // Recovery
    isRecovering: false,
    recoveryProgress: 0,
    recoveryStartAngle: 0,
    recoveryTargetRotation: 0,
    overshootPhase: 0,        // For oscillating recovery
    
    // Camera-aligned forward direction
    cameraForwardAngle: 0
};

// Physics constants
const CONFIG = {
    // Movement
    maxSpeed: 80,
    acceleration: 40,
    reverseAcceleration: 25,
    deceleration: 20,
    driftDeceleration: 15,
    
    // Steering
    steerSpeed: 2.5,
    driftSteerSpeed: 3.5,
    
    // Drift thresholds (degrees)
    minDriftAngle: 5,
    diagonalDriftMax: 65,
    donutMin: 65,
    donutMax: 80,
    spinOutThreshold: 80,
    
    // Drift physics
    driftAngleIncreaseRate: 120,    // Degrees per second when initiating drift
    driftAngleTapBoost: 15,          // Instant angle boost on tap
    driftMomentumRetention: 0.75,    // Forward momentum during drift
    driftRotationMultiplier: 2.0,    // Visual exaggeration
    
    // Recovery
    fastRecoverySpeed: 180,          // Degrees per second for <45° recovery
    slowRecoverySpeed: 90,           // Degrees per second for >45° recovery
    recoveryThreshold: 3,            // End recovery when within this angle
    
    // Donut mode
    donutSpeedDecay: 0.97,
    donutRotationSpeed: 200,
    
    // Camera
    cameraDistance: 12,
    cameraHeight: 6,
    cameraLookAhead: 3,
    cameraSmoothness: 0.05,
    donutOrbitSpeed: 0.8
};

// Time tracking
let lastTime = 0;
let donutOrbitAngle = 0;

// UI elements
let uiElements = {};

// ============================================================================
// INITIALIZATION
// ============================================================================

/**
 * Initialize the Three.js scene, camera, renderer, and all game objects
 */
function initScene() {
    // Create scene
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1a1a2e);
    scene.fog = new THREE.Fog(0x1a1a2e, 50, 200);
    
    // Create camera
    camera = new THREE.PerspectiveCamera(
        60,
        window.innerWidth / window.innerHeight,
        0.1,
        1000
    );
    camera.position.set(0, CONFIG.cameraHeight, CONFIG.cameraDistance);
    
    // Create renderer
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    
    document.getElementById('game-container').appendChild(renderer.domElement);
    
    // Lighting
    const ambientLight = new THREE.AmbientLight(0x404060, 0.6);
    scene.add(ambientLight);
    
    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionalLight.position.set(50, 100, 50);
    directionalLight.castShadow = true;
    directionalLight.shadow.mapSize.width = 2048;
    directionalLight.shadow.mapSize.height = 2048;
    directionalLight.shadow.camera.near = 10;
    directionalLight.shadow.camera.far = 200;
    directionalLight.shadow.camera.left = -50;
    directionalLight.shadow.camera.right = 50;
    directionalLight.shadow.camera.top = 50;
    directionalLight.shadow.camera.bottom = -50;
    scene.add(directionalLight);
    
    // Add subtle fill light
    const fillLight = new THREE.DirectionalLight(0x6688cc, 0.3);
    fillLight.position.set(-30, 50, -30);
    scene.add(fillLight);
    
    // Create ground
    createGround();
    
    // Create car
    createCar();
    
    // Initialize smoke particle system
    initSmokeParticles();
    
    // Cache UI elements
    uiElements = {
        driftStatus: document.getElementById('drift-status'),
        driftAngle: document.getElementById('drift-angle'),
        speed: document.getElementById('speed'),
        driftBarLeft: document.getElementById('drift-bar-left'),
        driftBarRight: document.getElementById('drift-bar-right')
    };
    
    // Handle window resize
    window.addEventListener('resize', onWindowResize);
}

/**
 * Create the ground plane with lane markings
 */
function createGround() {
    // Main ground plane
    const groundGeometry = new THREE.PlaneGeometry(500, 500);
    const groundMaterial = new THREE.MeshStandardMaterial({
        color: 0x2a2a3a,
        roughness: 0.9,
        metalness: 0.1
    });
    ground = new THREE.Mesh(groundGeometry, groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    
    // Lane lines (grid pattern)
    const linesMaterial = new THREE.MeshBasicMaterial({ color: 0x3a3a4a });
    
    // Create grid lines
    for (let i = -200; i <= 200; i += 20) {
        // Horizontal lines
        const hLineGeom = new THREE.PlaneGeometry(400, 0.3);
        const hLine = new THREE.Mesh(hLineGeom, linesMaterial);
        hLine.rotation.x = -Math.PI / 2;
        hLine.position.set(0, 0.01, i);
        scene.add(hLine);
        
        // Vertical lines
        const vLineGeom = new THREE.PlaneGeometry(0.3, 400);
        const vLine = new THREE.Mesh(vLineGeom, linesMaterial);
        vLine.rotation.x = -Math.PI / 2;
        vLine.position.set(i, 0.01, 0);
        scene.add(vLine);
    }
    
    // Center circle for donut reference
    const circleGeometry = new THREE.RingGeometry(15, 15.3, 64);
    const circleMaterial = new THREE.MeshBasicMaterial({ 
        color: 0x4a4a5a,
        side: THREE.DoubleSide 
    });
    const circle = new THREE.Mesh(circleGeometry, circleMaterial);
    circle.rotation.x = -Math.PI / 2;
    circle.position.y = 0.02;
    scene.add(circle);
}

/**
 * Create a low-poly car from basic geometries
 */
function createCar() {
    carGroup = new THREE.Group();
    
    // Car body (main chassis)
    const bodyGeometry = new THREE.BoxGeometry(2, 0.6, 4);
    const bodyMaterial = new THREE.MeshStandardMaterial({
        color: 0xff4444,
        roughness: 0.3,
        metalness: 0.6
    });
    const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
    body.position.y = 0.5;
    body.castShadow = true;
    carGroup.add(body);
    
    // Cabin (upper part)
    const cabinGeometry = new THREE.BoxGeometry(1.6, 0.5, 2);
    const cabinMaterial = new THREE.MeshStandardMaterial({
        color: 0x222233,
        roughness: 0.2,
        metalness: 0.8
    });
    const cabin = new THREE.Mesh(cabinGeometry, cabinMaterial);
    cabin.position.set(0, 1.05, -0.3);
    cabin.castShadow = true;
    carGroup.add(cabin);
    
    // Hood slope
    const hoodGeometry = new THREE.BoxGeometry(1.8, 0.3, 1.2);
    const hood = new THREE.Mesh(hoodGeometry, bodyMaterial);
    hood.position.set(0, 0.85, 1.1);
    hood.rotation.x = -0.2;
    hood.castShadow = true;
    carGroup.add(hood);
    
    // Rear spoiler
    const spoilerGeometry = new THREE.BoxGeometry(2.2, 0.1, 0.4);
    const spoilerMaterial = new THREE.MeshStandardMaterial({
        color: 0x111122,
        roughness: 0.3,
        metalness: 0.8
    });
    const spoiler = new THREE.Mesh(spoilerGeometry, spoilerMaterial);
    spoiler.position.set(0, 1.2, -1.8);
    spoiler.castShadow = true;
    carGroup.add(spoiler);
    
    // Spoiler stands
    const standGeometry = new THREE.BoxGeometry(0.1, 0.3, 0.1);
    const standLeft = new THREE.Mesh(standGeometry, spoilerMaterial);
    standLeft.position.set(-0.8, 1.0, -1.8);
    carGroup.add(standLeft);
    
    const standRight = new THREE.Mesh(standGeometry, spoilerMaterial);
    standRight.position.set(0.8, 1.0, -1.8);
    carGroup.add(standRight);
    
    // Wheels
    const wheelGeometry = new THREE.CylinderGeometry(0.35, 0.35, 0.25, 16);
    const wheelMaterial = new THREE.MeshStandardMaterial({
        color: 0x111111,
        roughness: 0.8,
        metalness: 0.2
    });
    
    // Wheel rim detail
    const rimGeometry = new THREE.CylinderGeometry(0.2, 0.2, 0.26, 8);
    const rimMaterial = new THREE.MeshStandardMaterial({
        color: 0xaaaaaa,
        roughness: 0.3,
        metalness: 0.8
    });
    
    const wheelPositions = [
        { x: -1.1, y: 0.35, z: 1.3 },   // Front left
        { x: 1.1, y: 0.35, z: 1.3 },    // Front right
        { x: -1.1, y: 0.35, z: -1.3 },  // Rear left
        { x: 1.1, y: 0.35, z: -1.3 }    // Rear right
    ];
    
    wheelPositions.forEach((pos, index) => {
        const wheelGroup = new THREE.Group();
        
        const wheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
        wheel.rotation.z = Math.PI / 2;
        wheel.castShadow = true;
        wheelGroup.add(wheel);
        
        const rim = new THREE.Mesh(rimGeometry, rimMaterial);
        rim.rotation.z = Math.PI / 2;
        wheelGroup.add(rim);
        
        wheelGroup.position.set(pos.x, pos.y, pos.z);
        carGroup.add(wheelGroup);
        wheels.push(wheelGroup);
    });
    
    // Headlights
    const headlightGeometry = new THREE.BoxGeometry(0.3, 0.2, 0.1);
    const headlightMaterial = new THREE.MeshBasicMaterial({ color: 0xffffcc });
    
    const headlightLeft = new THREE.Mesh(headlightGeometry, headlightMaterial);
    headlightLeft.position.set(-0.6, 0.5, 2.01);
    carGroup.add(headlightLeft);
    
    const headlightRight = new THREE.Mesh(headlightGeometry, headlightMaterial);
    headlightRight.position.set(0.6, 0.5, 2.01);
    carGroup.add(headlightRight);
    
    // Taillights
    const taillightMaterial = new THREE.MeshBasicMaterial({ color: 0xff0000 });
    
    const taillightLeft = new THREE.Mesh(headlightGeometry, taillightMaterial);
    taillightLeft.position.set(-0.6, 0.5, -2.01);
    carGroup.add(taillightLeft);
    
    const taillightRight = new THREE.Mesh(headlightGeometry, taillightMaterial);
    taillightRight.position.set(0.6, 0.5, -2.01);
    carGroup.add(taillightRight);
    
    scene.add(carGroup);
    car = carGroup;
}

/**
 * Initialize the smoke particle system for drift effects
 */
function initSmokeParticles() {
    // Pre-create a pool of smoke particles
    const smokeGeometry = new THREE.SphereGeometry(0.3, 6, 6);
    const smokeMaterial = new THREE.MeshBasicMaterial({
        color: 0xcccccc,
        transparent: true,
        opacity: 0.6
    });
    
    for (let i = 0; i < 100; i++) {
        const particle = new THREE.Mesh(smokeGeometry, smokeMaterial.clone());
        particle.visible = false;
        particle.userData = {
            life: 0,
            maxLife: 1,
            velocity: { x: 0, y: 0, z: 0 },
            active: false
        };
        scene.add(particle);
        smokeParticles.push(particle);
    }
}

// ============================================================================
// INPUT HANDLING
// ============================================================================

/**
 * Set up keyboard event listeners
 */
function setupInput() {
    window.addEventListener('keydown', (e) => {
        const key = e.key.toLowerCase();
        
        if (key === 'w') keys.w = true;
        if (key === 's') keys.s = true;
        if (key === 'a') keys.a = true;
        if (key === 'd') keys.d = true;
        if (key === ' ') {
            if (!keys.space) {
                keys.spaceJustPressed = true;
            }
            keys.space = true;
            e.preventDefault();
        }
    });
    
    window.addEventListener('keyup', (e) => {
        const key = e.key.toLowerCase();
        
        if (key === 'w') keys.w = false;
        if (key === 's') keys.s = false;
        if (key === 'a') keys.a = false;
        if (key === 'd') keys.d = false;
        if (key === ' ') {
            keys.space = false;
            keys.spaceTapped = false;
        }
    });
}

/**
 * Process current input state and update physics accordingly
 */
function handleInput(deltaTime) {
    const steering = (keys.a ? -1 : 0) + (keys.d ? 1 : 0);
    const throttle = (keys.w ? 1 : 0) + (keys.s ? -1 : 0);
    
    // Handle acceleration/deceleration
    if (throttle > 0) {
        // Forward acceleration
        const accelRate = physics.isDrifting ? 
            CONFIG.acceleration * CONFIG.driftMomentumRetention : 
            CONFIG.acceleration;
        physics.speed = Math.min(physics.speed + accelRate * deltaTime, CONFIG.maxSpeed);
    } else if (throttle < 0) {
        // Reverse
        physics.speed = Math.max(physics.speed - CONFIG.reverseAcceleration * deltaTime, -CONFIG.maxSpeed * 0.4);
    } else {
        // Natural deceleration
        const decelRate = physics.isDrifting ? CONFIG.driftDeceleration : CONFIG.deceleration;
        if (physics.speed > 0) {
            physics.speed = Math.max(0, physics.speed - decelRate * deltaTime);
        } else if (physics.speed < 0) {
            physics.speed = Math.min(0, physics.speed + decelRate * deltaTime);
        }
    }
    
    // Handle drift initiation and control
    if (keys.space && Math.abs(physics.speed) > 5) {
        if (!physics.isDrifting && !physics.isRecovering) {
            // Start drifting - need steering input to begin
            if (steering !== 0) {
                physics.isDrifting = true;
                physics.driftDirection = steering;
                physics.isRecovering = false;
            }
        }
        
        if (physics.isDrifting) {
            // Handle space tap boost (clutch kick)
            if (keys.spaceJustPressed) {
                physics.driftAngle = Math.min(
                    physics.driftAngle + CONFIG.driftAngleTapBoost,
                    CONFIG.spinOutThreshold
                );
                keys.spaceJustPressed = false;
            }
            
            // Continuous drift angle increase while holding space
            const angleIncreaseRate = CONFIG.driftAngleIncreaseRate * 
                (1 - physics.driftAngle / CONFIG.spinOutThreshold * 0.5);
            
            physics.driftAngle = Math.min(
                physics.driftAngle + angleIncreaseRate * deltaTime,
                CONFIG.spinOutThreshold
            );
            
            // Steering affects drift angle
            if (steering === physics.driftDirection) {
                // Counter-steering reduces drift angle slightly
                physics.driftAngle = Math.max(
                    CONFIG.minDriftAngle,
                    physics.driftAngle - CONFIG.driftAngleIncreaseRate * 0.3 * deltaTime
                );
            } else if (steering === -physics.driftDirection) {
                // Steering into drift increases angle
                physics.driftAngle = Math.min(
                    physics.driftAngle + CONFIG.driftAngleIncreaseRate * 0.5 * deltaTime,
                    CONFIG.spinOutThreshold
                );
            }
            
            // Check for donut mode
            physics.isInDonut = physics.driftAngle >= CONFIG.donutMin && 
                               physics.driftAngle <= CONFIG.donutMax;
            
            // Donut mode speed decay
            if (physics.isInDonut) {
                physics.speed *= CONFIG.donutSpeedDecay;
                physics.speed = Math.max(physics.speed, 15); // Minimum donut speed
            }
        }
    } else if (physics.isDrifting && !keys.space) {
        // Space released - start recovery
        physics.isDrifting = false;
        physics.isRecovering = true;
        physics.recoveryProgress = 0;
        physics.recoveryStartAngle = physics.driftAngle;
        physics.overshootPhase = 0;
        
        // Set recovery target to current camera forward direction
        physics.recoveryTargetRotation = physics.cameraForwardAngle;
    }
    
    keys.spaceJustPressed = false;
    
    // Normal steering (when not drifting)
    if (!physics.isDrifting && !physics.isRecovering && Math.abs(physics.speed) > 0.1) {
        const steerAmount = steering * CONFIG.steerSpeed * deltaTime * 
            Math.min(1, Math.abs(physics.speed) / 20);
        physics.carRotation += steerAmount * Math.sign(physics.speed);
    }
}

// ============================================================================
// DRIFT PHYSICS
// ============================================================================

/**
 * Update drift physics including angle, rotation, and recovery
 */
function updateDrift(deltaTime) {
    if (physics.isDrifting) {
        // Calculate rotation based on drift angle
        // Higher angles = slower rotation response
        const rotationScale = 1 - (physics.driftAngle / CONFIG.spinOutThreshold) * 0.6;
        const driftRotation = physics.driftDirection * 
            CONFIG.driftSteerSpeed * 
            rotationScale * 
            deltaTime;
        
        physics.carRotation += driftRotation;
        
        // Spin out handling
        if (physics.driftAngle >= CONFIG.spinOutThreshold) {
            // Rapid spin
            physics.carRotation += physics.driftDirection * 4 * deltaTime;
            physics.speed *= 0.98;
            
            // End drift after spin
            if (Math.random() < deltaTime * 2) {
                physics.isDrifting = false;
                physics.isRecovering = true;
                physics.recoveryProgress = 0;
                physics.recoveryStartAngle = physics.driftAngle;
                physics.recoveryTargetRotation = physics.cameraForwardAngle;
            }
        }
        
        // Update drift intensity for visual effects
        physics.driftIntensity = physics.driftAngle / CONFIG.spinOutThreshold;
        
    } else if (physics.isRecovering) {
        // Recovery physics
        const recoverySpeed = physics.recoveryStartAngle < 45 ? 
            CONFIG.fastRecoverySpeed : CONFIG.slowRecoverySpeed;
        
        // Overshoot calculation
        let overshootAmount = 0;
        if (physics.recoveryStartAngle < 45) {
            // Small overshoot for small drift angles
            if (physics.overshootPhase === 0 && physics.driftAngle < 10) {
                physics.overshootPhase = 1;
            }
            if (physics.overshootPhase === 1) {
                overshootAmount = -10 * (1 - physics.recoveryProgress);
            } else if (physics.overshootPhase === 2) {
                overshootAmount = 5 * (1 - physics.recoveryProgress);
            }
        } else {
            // Larger overshoot for big drift angles
            if (physics.overshootPhase === 0 && physics.driftAngle < 15) {
                physics.overshootPhase = 1;
            }
            if (physics.overshootPhase === 1) {
                overshootAmount = -25 * (1 - physics.recoveryProgress);
            } else if (physics.overshootPhase === 2) {
                overshootAmount = 10 * (1 - physics.recoveryProgress);
            }
        }
        
        // Reduce drift angle during recovery
        physics.driftAngle = Math.max(0, physics.driftAngle - recoverySpeed * deltaTime);
        physics.recoveryProgress = Math.min(1, physics.recoveryProgress + deltaTime * 2);
        
        // Smoothly rotate car toward target
        const angleDiff = physics.recoveryTargetRotation - physics.carRotation;
        const normalizedDiff = ((angleDiff + Math.PI) % (2 * Math.PI)) - Math.PI;
        
        const rotationSpeed = recoverySpeed * 0.02 * deltaTime;
        physics.carRotation += normalizedDiff * rotationSpeed;
        
        // Check if recovery is complete
        if (physics.driftAngle < CONFIG.recoveryThreshold) {
            // Progress through overshoot phases
            if (physics.overshootPhase === 1 && physics.driftAngle < 2) {
                physics.overshootPhase = 2;
                physics.driftAngle = Math.abs(overshootAmount) * 0.3;
            } else if (physics.overshootPhase === 2 && physics.driftAngle < 1) {
                // Recovery complete
                physics.isRecovering = false;
                physics.driftAngle = 0;
                physics.driftDirection = 0;
                physics.overshootPhase = 0;
                physics.driftIntensity = 0;
            } else if (physics.overshootPhase === 0) {
                physics.driftAngle = 0;
                physics.isRecovering = false;
                physics.driftDirection = 0;
                physics.driftIntensity = 0;
            }
        }
        
        // Gradually reduce drift intensity during recovery
        physics.driftIntensity = physics.driftAngle / CONFIG.spinOutThreshold;
        
    } else {
        // Not drifting - ensure clean state
        physics.driftAngle = 0;
        physics.driftIntensity = 0;
    }
}

// ============================================================================
// MOVEMENT
// ============================================================================

/**
 * Update car movement and position based on physics state
 */
function updateMovement(deltaTime) {
    // Calculate movement direction
    let moveAngle = physics.carRotation;
    
    if (physics.isDrifting || physics.isRecovering) {
        // During drift, movement direction is offset from car facing
        const driftOffset = physics.driftDirection * 
            (physics.driftAngle * Math.PI / 180) * 
            (physics.isDrifting ? 0.7 : 0.3);
        moveAngle = physics.carRotation - driftOffset;
    }
    
    // Update velocity based on movement direction
    const speedFactor = physics.speed * deltaTime;
    physics.velocity.x = Math.sin(moveAngle) * speedFactor;
    physics.velocity.z = Math.cos(moveAngle) * speedFactor;
    
    // Update position
    physics.position.x += physics.velocity.x;
    physics.position.z += physics.velocity.z;
    
    // Update travel direction for reference
    if (Math.abs(physics.speed) > 1) {
        physics.travelDirection = Math.atan2(physics.velocity.x, physics.velocity.z);
    }
    
    // Apply to car model
    car.position.x = physics.position.x;
    car.position.z = physics.position.z;
    
    // Visual rotation with drift exaggeration
    let visualRotation = physics.carRotation;
    if (physics.isDrifting || physics.isRecovering) {
        const exaggeration = physics.driftDirection * 
            (physics.driftAngle * Math.PI / 180) * 
            CONFIG.driftRotationMultiplier;
        visualRotation += exaggeration;
    }
    car.rotation.y = -visualRotation;
    
    // Rotate wheels
    const wheelRotation = physics.speed * deltaTime * 0.5;
    wheels.forEach((wheel, index) => {
        // Spin wheels
        wheel.children[0].rotation.x += wheelRotation;
        wheel.children[1].rotation.x += wheelRotation;
        
        // Front wheel steering
        if (index < 2) {
            const steerAngle = (keys.a ? 0.3 : 0) + (keys.d ? -0.3 : 0);
            wheel.rotation.y = steerAngle;
        }
    });
}

// ============================================================================
// CAMERA
// ============================================================================

/**
 * Update camera position and orientation
 */
function updateCamera(deltaTime) {
    if (physics.isInDonut && physics.isDrifting) {
        // Donut mode: orbit around car
        donutOrbitAngle += CONFIG.donutOrbitSpeed * deltaTime * physics.driftDirection;
        
        const orbitX = Math.sin(donutOrbitAngle) * CONFIG.cameraDistance;
        const orbitZ = Math.cos(donutOrbitAngle) * CONFIG.cameraDistance;
        
        const targetPos = {
            x: physics.position.x + orbitX,
            y: CONFIG.cameraHeight,
            z: physics.position.z + orbitZ
        };
        
        camera.position.x += (targetPos.x - camera.position.x) * 0.05;
        camera.position.y += (targetPos.y - camera.position.y) * 0.05;
        camera.position.z += (targetPos.z - camera.position.z) * 0.05;
        
        camera.lookAt(physics.position.x, 1, physics.position.z);
        
    } else {
        // Normal chase camera
        donutOrbitAngle = physics.carRotation; // Reset orbit angle
        
        // Camera position behind car
        const cameraOffset = {
            x: -Math.sin(physics.carRotation) * CONFIG.cameraDistance,
            z: -Math.cos(physics.carRotation) * CONFIG.cameraDistance
        };
        
        const targetCameraPos = {
            x: physics.position.x + cameraOffset.x,
            y: CONFIG.cameraHeight,
            z: physics.position.z + cameraOffset.z
        };
        
        // Smooth camera follow
        camera.position.x += (targetCameraPos.x - camera.position.x) * CONFIG.cameraSmoothness;
        camera.position.y += (targetCameraPos.y - camera.position.y) * CONFIG.cameraSmoothness;
        camera.position.z += (targetCameraPos.z - camera.position.z) * CONFIG.cameraSmoothness;
        
        // Look at point ahead of car
        const lookAtOffset = {
            x: Math.sin(physics.carRotation) * CONFIG.cameraLookAhead,
            z: Math.cos(physics.carRotation) * CONFIG.cameraLookAhead
        };
        
        camera.lookAt(
            physics.position.x + lookAtOffset.x,
            1,
            physics.position.z + lookAtOffset.z
        );
    }
    
    // Update camera forward angle for drift recovery alignment
    const cameraDir = new THREE.Vector3();
    camera.getWorldDirection(cameraDir);
    physics.cameraForwardAngle = Math.atan2(cameraDir.x, cameraDir.z);
}

// ============================================================================
// VISUAL EFFECTS
// ============================================================================

/**
 * Update smoke particles for drift effect
 */
function updateSmokeParticles(deltaTime) {
    // Spawn new particles during drift
    if ((physics.isDrifting || physics.isRecovering) && physics.driftIntensity > 0.1) {
        const spawnRate = physics.driftIntensity * 5; // Particles per frame
        const spawnCount = Math.floor(spawnRate * (1 + Math.random()));
        
        for (let i = 0; i < spawnCount; i++) {
            spawnSmokeParticle();
        }
    }
    
    // Update existing particles
    smokeParticles.forEach(particle => {
        if (particle.userData.active) {
            particle.userData.life += deltaTime;
            
            if (particle.userData.life >= particle.userData.maxLife) {
                // Particle expired
                particle.visible = false;
                particle.userData.active = false;
            } else {
                // Update position
                particle.position.x += particle.userData.velocity.x * deltaTime;
                particle.position.y += particle.userData.velocity.y * deltaTime;
                particle.position.z += particle.userData.velocity.z * deltaTime;
                
                // Fade out
                const lifeRatio = particle.userData.life / particle.userData.maxLife;
                particle.material.opacity = 0.6 * (1 - lifeRatio);
                
                // Grow
                const scale = 1 + lifeRatio * 2;
                particle.scale.set(scale, scale, scale);
            }
        }
    });
}

/**
 * Spawn a single smoke particle near the rear wheels
 */
function spawnSmokeParticle() {
    // Find an inactive particle
    const particle = smokeParticles.find(p => !p.userData.active);
    if (!particle) return;
    
    // Spawn position near rear wheels
    const side = Math.random() > 0.5 ? 1 : -1;
    const rearWheelLocal = {
        x: side * 1.1,
        y: 0.2,
        z: -1.5
    };
    
    // Transform to world position
    const cos = Math.cos(-physics.carRotation);
    const sin = Math.sin(-physics.carRotation);
    
    particle.position.set(
        physics.position.x + rearWheelLocal.x * cos - rearWheelLocal.z * sin,
        rearWheelLocal.y,
        physics.position.z + rearWheelLocal.x * sin + rearWheelLocal.z * cos
    );
    
    // Set velocity (drift away from car)
    const driftVelAngle = physics.carRotation + Math.PI + (Math.random() - 0.5) * 0.5;
    const speed = 2 + Math.random() * 3;
    
    particle.userData.velocity = {
        x: Math.sin(driftVelAngle) * speed,
        y: 1 + Math.random() * 2,
        z: Math.cos(driftVelAngle) * speed
    };
    
    particle.userData.life = 0;
    particle.userData.maxLife = 0.8 + Math.random() * 0.4;
    particle.userData.active = true;
    particle.visible = true;
    particle.scale.set(1, 1, 1);
    particle.material.opacity = 0.6;
}

// ============================================================================
// UI
// ============================================================================

/**
 * Update the UI overlay with current game state
 */
function updateUI() {
    // Drift status
    const isDriftActive = physics.isDrifting || physics.isRecovering;
    uiElements.driftStatus.textContent = isDriftActive ? 'ON' : 'OFF';
    uiElements.driftStatus.className = 'value ' + (isDriftActive ? 'on' : 'off');
    
    // Drift angle
    const displayAngle = Math.round(physics.driftAngle);
    uiElements.driftAngle.textContent = displayAngle + '°';
    
    // Speed
    const displaySpeed = Math.round(Math.abs(physics.speed));
    uiElements.speed.textContent = displaySpeed;
    
    // Drift bar
    const barPercent = Math.min(100, (physics.driftAngle / 80) * 100);
    
    if (physics.driftDirection <= 0) {
        uiElements.driftBarLeft.style.width = barPercent * 0.5 + '%';
        uiElements.driftBarRight.style.width = '0%';
    } else {
        uiElements.driftBarRight.style.width = barPercent * 0.5 + '%';
        uiElements.driftBarLeft.style.width = '0%';
    }
    
    // Color based on angle
    let barColor;
    if (physics.driftAngle < 45) {
        const ratio = physics.driftAngle / 45;
        barColor = interpolateColor('#00ff88', '#ffff00', ratio);
    } else {
        const ratio = (physics.driftAngle - 45) / 35;
        barColor = interpolateColor('#ffff00', '#ff4444', Math.min(1, ratio));
    }
    
    uiElements.driftBarLeft.style.background = `linear-gradient(to left, ${barColor}, ${barColor})`;
    uiElements.driftBarRight.style.background = `linear-gradient(to right, ${barColor}, ${barColor})`;
}

/**
 * Interpolate between two colors
 */
function interpolateColor(color1, color2, ratio) {
    const hex = (c) => parseInt(c.slice(1), 16);
    const r = (c) => (c >> 16) & 255;
    const g = (c) => (c >> 8) & 255;
    const b = (c) => c & 255;
    
    const c1 = hex(color1);
    const c2 = hex(color2);
    
    const newR = Math.round(r(c1) + (r(c2) - r(c1)) * ratio);
    const newG = Math.round(g(c1) + (g(c2) - g(c1)) * ratio);
    const newB = Math.round(b(c1) + (b(c2) - b(c1)) * ratio);
    
    return `rgb(${newR}, ${newG}, ${newB})`;
}

// ============================================================================
// MAIN LOOP
// ============================================================================

/**
 * Main animation/render loop
 */
function renderLoop(currentTime) {
    requestAnimationFrame(renderLoop);
    
    // Calculate delta time (cap at 100ms to prevent physics explosions)
    const deltaTime = Math.min((currentTime - lastTime) / 1000, 0.1);
    lastTime = currentTime;
    
    // Skip first frame (no valid delta)
    if (deltaTime <= 0) return;
    
    // Update game systems
    handleInput(deltaTime);
    updateDrift(deltaTime);
    updateMovement(deltaTime);
    updateCamera(deltaTime);
    updateSmokeParticles(deltaTime);
    updateUI();
    
    // Render
    renderer.render(scene, camera);
}

/**
 * Handle window resize
 */
function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

// ============================================================================
// INITIALIZATION
// ============================================================================

// Start the game when the page loads
window.addEventListener('DOMContentLoaded', () => {
    initScene();
    setupInput();
    requestAnimationFrame(renderLoop);
});
