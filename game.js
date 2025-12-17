import * as THREE from './three.module.js';

// ============================================================================
// GAME STATE
// ============================================================================

const gameState = {
    // Input
    keys: {
        w: false,
        a: false,
        s: false,
        d: false,
        space: false,
        spaceJustPressed: false
    },
    
    // Car physics
    velocity: new THREE.Vector3(0, 0, 0),
    speed: 0,
    acceleration: 0,
    maxSpeed: 150,
    accelRate: 80,
    decelRate: 40,
    reverseSpeed: 50,
    
    // Drift state
    isDrifting: false,
    driftAngle: 0, // Current drift angle in degrees
    driftDirection: 0, // -1 for left, 1 for right, 0 for none
    targetDriftAngle: 0,
    driftAngleVelocity: 0,
    isInDonutMode: false,
    recoveryMode: false,
    newStraightDirection: 0, // Target direction after drift recovery
    
    // Car rotation
    carRotation: 0, // Current car facing direction in radians
    travelDirection: 0, // Direction of actual movement
    steeringAngle: 0,
    normalSteerSpeed: 1.5, // Normal steering speed (not drifting)
    
    // Camera
    cameraOrbitAngle: 0,
    cameraOrbitSpeed: 0,
    isOrbiting: false
};

// ============================================================================
// SCENE SETUP
// ============================================================================

let scene, camera, renderer, car, ground, smokeParticles = [];
let clock = new THREE.Clock();

function initScene() {
    // Scene
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x87ceeb);
    scene.fog = new THREE.Fog(0x87ceeb, 200, 500);
    
    // Camera
    camera = new THREE.PerspectiveCamera(
        75,
        window.innerWidth / window.innerHeight,
        0.1,
        1000
    );
    camera.position.set(0, 15, 30);
    
    // Renderer
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    document.getElementById('game-container').appendChild(renderer.domElement);
    
    // Lights
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambientLight);
    
    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionalLight.position.set(50, 100, 50);
    directionalLight.castShadow = true;
    directionalLight.shadow.camera.left = -100;
    directionalLight.shadow.camera.right = 100;
    directionalLight.shadow.camera.top = 100;
    directionalLight.shadow.camera.bottom = -100;
    scene.add(directionalLight);
    
    // Ground
    createGround();
    
    // Car
    createCar();
    
    // Window resize
    window.addEventListener('resize', onWindowResize, false);
}

function createGround() {
    // Main ground plane
    const groundGeometry = new THREE.PlaneGeometry(1000, 1000);
    const groundMaterial = new THREE.MeshLambertMaterial({ color: 0x404040 });
    ground = new THREE.Mesh(groundGeometry, groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    
    // Lane lines - create a grid pattern
    const lineMaterial = new THREE.LineBasicMaterial({ color: 0x606060 });
    
    // Horizontal lines
    for (let i = -500; i <= 500; i += 50) {
        const lineGeometry = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(-500, 0.1, i),
            new THREE.Vector3(500, 0.1, i)
        ]);
        const line = new THREE.Line(lineGeometry, lineMaterial);
        scene.add(line);
    }
    
    // Vertical lines
    for (let i = -500; i <= 500; i += 50) {
        const lineGeometry = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(i, 0.1, -500),
            new THREE.Vector3(i, 0.1, 500)
        ]);
        const line = new THREE.Line(lineGeometry, lineMaterial);
        scene.add(line);
    }
}

function createCar() {
    car = new THREE.Group();
    
    // Car body (main chassis)
    const bodyGeometry = new THREE.BoxGeometry(4, 1.5, 7);
    const bodyMaterial = new THREE.MeshPhongMaterial({ color: 0xff4444 });
    const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
    body.position.y = 1.5;
    body.castShadow = true;
    car.add(body);
    
    // Car roof/cabin
    const cabinGeometry = new THREE.BoxGeometry(3.5, 1.2, 3.5);
    const cabin = new THREE.Mesh(cabinGeometry, bodyMaterial);
    cabin.position.set(0, 2.6, -0.5);
    cabin.castShadow = true;
    car.add(cabin);
    
    // Windshield
    const windshieldGeometry = new THREE.BoxGeometry(3.3, 1, 0.2);
    const windshieldMaterial = new THREE.MeshPhongMaterial({ 
        color: 0x88ccff, 
        transparent: true, 
        opacity: 0.6 
    });
    const windshield = new THREE.Mesh(windshieldGeometry, windshieldMaterial);
    windshield.position.set(0, 2.8, 1.2);
    windshield.rotation.x = -0.3;
    car.add(windshield);
    
    // Wheels
    const wheelGeometry = new THREE.CylinderGeometry(0.8, 0.8, 0.5, 16);
    const wheelMaterial = new THREE.MeshPhongMaterial({ color: 0x222222 });
    
    const wheelPositions = [
        { x: -2.2, z: 2.5 },   // Front left
        { x: 2.2, z: 2.5 },    // Front right
        { x: -2.2, z: -2.5 },  // Rear left
        { x: 2.2, z: -2.5 }    // Rear right
    ];
    
    wheelPositions.forEach(pos => {
        const wheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(pos.x, 0.8, pos.z);
        wheel.castShadow = true;
        car.add(wheel);
    });
    
    // Spoiler
    const spoilerGeometry = new THREE.BoxGeometry(3.8, 0.2, 1);
    const spoiler = new THREE.Mesh(spoilerGeometry, bodyMaterial);
    spoiler.position.set(0, 2.5, -3.5);
    car.add(spoiler);
    
    car.position.y = 0;
    scene.add(car);
}

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

// ============================================================================
// INPUT HANDLING
// ============================================================================

function setupInput() {
    window.addEventListener('keydown', (e) => {
        const key = e.key.toLowerCase();
        if (key === 'w') gameState.keys.w = true;
        if (key === 'a') gameState.keys.a = true;
        if (key === 's') gameState.keys.s = true;
        if (key === 'd') gameState.keys.d = true;
        if (key === ' ') {
            e.preventDefault();
            if (!gameState.keys.space) {
                gameState.keys.spaceJustPressed = true;
            }
            gameState.keys.space = true;
        }
    });
    
    window.addEventListener('keyup', (e) => {
        const key = e.key.toLowerCase();
        if (key === 'w') gameState.keys.w = false;
        if (key === 'a') gameState.keys.a = false;
        if (key === 's') gameState.keys.s = false;
        if (key === 'd') gameState.keys.d = false;
        if (key === ' ') {
            gameState.keys.space = false;
            gameState.keys.spaceJustPressed = false;
            
            // Start recovery when space is released
            if (gameState.isDrifting) {
                startRecovery();
            }
        }
    });
}

// ============================================================================
// DRIFT PHYSICS
// ============================================================================

function updateDrift(deltaTime) {
    const absAngle = Math.abs(gameState.driftAngle);
    
    // Handle space key for drift control
    if (gameState.keys.space && gameState.speed > 20) {
        // Entering or maintaining drift
        if (!gameState.isDrifting) {
            gameState.isDrifting = true;
            gameState.recoveryMode = false;
        }
        
        // Determine drift direction from A/D input
        if (gameState.keys.a && !gameState.keys.d) {
            gameState.driftDirection = -1;
        } else if (gameState.keys.d && !gameState.keys.a) {
            gameState.driftDirection = 1;
        }
        
        // Space just pressed = drift burst (clutch kick)
        if (gameState.keys.spaceJustPressed) {
            gameState.driftAngle += gameState.driftDirection * 15;
            gameState.keys.spaceJustPressed = false;
        }
        
        // Holding space + A/D = adjust drift angle smoothly
        if (gameState.driftDirection !== 0) {
            const angleIncreaseRate = 60; // degrees per second
            gameState.targetDriftAngle += gameState.driftDirection * angleIncreaseRate * deltaTime;
            
            // Clamp target angle
            gameState.targetDriftAngle = Math.max(-85, Math.min(85, gameState.targetDriftAngle));
        }
        
        // Smooth drift angle toward target
        const driftSmoothSpeed = 180; // degrees per second
        const angleDiff = gameState.targetDriftAngle - gameState.driftAngle;
        gameState.driftAngle += Math.sign(angleDiff) * Math.min(Math.abs(angleDiff), driftSmoothSpeed * deltaTime);
        
    } else if (gameState.isDrifting && !gameState.keys.space) {
        // Space released but still drifting - already handled in keyup
    } else if (!gameState.isDrifting) {
        // Not drifting - reset
        gameState.driftAngle = 0;
        gameState.targetDriftAngle = 0;
        gameState.driftDirection = 0;
    }
    
    // Check for different drift zones
    if (gameState.isDrifting && !gameState.recoveryMode) {
        if (absAngle >= 80) {
            // SPIN-OUT ZONE - lose control
            handleSpinOut(deltaTime);
        } else if (absAngle >= 65 && absAngle < 80) {
            // DONUT ZONE - sustained circles
            gameState.isInDonutMode = true;
            gameState.isOrbiting = true;
        } else {
            // DIAGONAL DRIFT ZONE - normal drift
            gameState.isInDonutMode = false;
        }
    } else {
        gameState.isInDonutMode = false;
        if (!gameState.recoveryMode) {
            gameState.isOrbiting = false;
        }
    }
    
    // Apply rotation based on drift angle
    if (gameState.isDrifting && !gameState.recoveryMode) {
        // Rotation speed scales inversely with drift angle
        const baseRotationSpeed = 2.0;
        const angleNormalized = absAngle / 80; // 0 to 1
        const rotationSpeed = baseRotationSpeed * (1 - angleNormalized * 0.7);
        
        const rotationAmount = (gameState.driftAngle / 80) * rotationSpeed * deltaTime;
        gameState.carRotation += rotationAmount;
        
        // Donut mode - tighter rotation
        if (gameState.isInDonutMode) {
            gameState.carRotation += Math.sign(gameState.driftAngle) * 1.5 * deltaTime;
            // Slow down during donuts
            gameState.speed *= 0.98;
        }
    }
}

function handleSpinOut(deltaTime) {
    // Spin out - rapid rotation
    const spinSpeed = 4.0;
    gameState.carRotation += Math.sign(gameState.driftAngle) * spinSpeed * deltaTime;
    
    // Rapidly reduce drift angle back toward recovery
    gameState.driftAngle *= 0.95;
    
    if (Math.abs(gameState.driftAngle) < 65) {
        // Exited spin-out, start recovery
        startRecovery();
    }
}

function startRecovery() {
    gameState.recoveryMode = true;
    gameState.isDrifting = false;
    
    // Set new straight direction to match camera's current facing
    // Camera looks at the car, so we derive the forward direction from camera position
    const camToCar = new THREE.Vector3();
    camToCar.subVectors(car.position, camera.position);
    camToCar.y = 0;
    camToCar.normalize();
    
    // The new straight direction is opposite to camera-to-car vector (camera is behind)
    gameState.newStraightDirection = Math.atan2(-camToCar.x, -camToCar.z);
}

function updateRecovery(deltaTime) {
    if (!gameState.recoveryMode) return;
    
    const absAngle = Math.abs(gameState.driftAngle);
    
    // Determine recovery speed based on previous drift angle
    let recoverySpeed;
    if (absAngle > 45) {
        recoverySpeed = 120; // Slower recovery for high angles
    } else {
        recoverySpeed = 200; // Faster recovery for low angles
    }
    
    // Reduce drift angle toward zero
    const angleReduction = recoverySpeed * deltaTime;
    if (Math.abs(gameState.driftAngle) > angleReduction) {
        gameState.driftAngle -= Math.sign(gameState.driftAngle) * angleReduction;
    } else {
        // Near zero - add overshoot effect
        const overshootAmount = absAngle > 45 ? 25 : 10;
        gameState.driftAngle = -Math.sign(gameState.driftAngle) * overshootAmount * 0.3;
    }
    
    // Smoothly rotate car toward new straight direction
    let angleDiff = gameState.newStraightDirection - gameState.carRotation;
    
    // Normalize angle difference to -PI to PI
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
    
    const rotationSpeed = 2.5;
    const rotationAmount = Math.sign(angleDiff) * Math.min(Math.abs(angleDiff), rotationSpeed * deltaTime);
    gameState.carRotation += rotationAmount;
    
    // Check if recovery is complete
    if (Math.abs(gameState.driftAngle) < 3 && Math.abs(angleDiff) < 0.05) {
        gameState.recoveryMode = false;
        gameState.driftAngle = 0;
        gameState.targetDriftAngle = 0;
        gameState.carRotation = gameState.newStraightDirection;
        gameState.isOrbiting = false;
    }
}

// ============================================================================
// MOVEMENT & STEERING
// ============================================================================

function updateMovement(deltaTime) {
    // Acceleration/Deceleration based on W/S keys
    if (gameState.keys.w) {
        // Reduce acceleration during drift
        const driftPenalty = gameState.isDrifting ? 0.75 : 1.0;
        gameState.acceleration = gameState.accelRate * driftPenalty;
    } else if (gameState.keys.s) {
        gameState.acceleration = -gameState.accelRate * 0.6;
    } else {
        gameState.acceleration = 0;
    }
    
    // Apply acceleration
    gameState.speed += gameState.acceleration * deltaTime;
    
    // Apply friction/deceleration
    if (gameState.acceleration === 0) {
        if (Math.abs(gameState.speed) > 0.1) {
            gameState.speed -= Math.sign(gameState.speed) * gameState.decelRate * deltaTime;
        } else {
            gameState.speed = 0;
        }
    }
    
    // Clamp speed
    if (gameState.speed > 0) {
        gameState.speed = Math.min(gameState.speed, gameState.maxSpeed);
    } else {
        gameState.speed = Math.max(gameState.speed, -gameState.reverseSpeed);
    }
    
    // Normal steering (when not drifting)
    if (!gameState.isDrifting && !gameState.recoveryMode) {
        if (gameState.keys.a) {
            gameState.carRotation += gameState.normalSteerSpeed * deltaTime * (gameState.speed / gameState.maxSpeed);
        }
        if (gameState.keys.d) {
            gameState.carRotation -= gameState.normalSteerSpeed * deltaTime * (gameState.speed / gameState.maxSpeed);
        }
    }
    
    // Calculate travel direction (combines car rotation and drift offset)
    const driftOffsetRadians = (gameState.driftAngle * Math.PI / 180);
    gameState.travelDirection = gameState.carRotation + driftOffsetRadians;
    
    // During drift, maintain partial forward momentum in the drift direction
    let effectiveSpeed = gameState.speed;
    if (gameState.isDrifting || gameState.recoveryMode) {
        const driftMomentumRatio = 0.75; // 75% of speed maintained during drift
        effectiveSpeed *= driftMomentumRatio;
    }
    
    // Update velocity based on travel direction
    gameState.velocity.x = Math.sin(gameState.travelDirection) * effectiveSpeed;
    gameState.velocity.z = Math.cos(gameState.travelDirection) * effectiveSpeed;
    
    // Apply velocity to car position
    car.position.x += gameState.velocity.x * deltaTime;
    car.position.z += gameState.velocity.z * deltaTime;
    
    // Visual car rotation (exaggerate drift angle for visual effect)
    const visualDriftMultiplier = 2.0;
    const visualRotation = gameState.carRotation - (gameState.driftAngle * Math.PI / 180) * visualDriftMultiplier;
    car.rotation.y = visualRotation;
    
    // Spawn drift smoke
    if (gameState.isDrifting && Math.abs(gameState.driftAngle) > 10) {
        spawnDriftSmoke();
    }
}

// ============================================================================
// CAMERA SYSTEM
// ============================================================================

function updateCamera(deltaTime) {
    if (gameState.isInDonutMode || gameState.recoveryMode && gameState.isOrbiting) {
        // Orbit mode during donuts
        const orbitRadius = 25;
        const orbitHeight = 12;
        const orbitSpeed = 0.8;
        
        gameState.cameraOrbitAngle += orbitSpeed * deltaTime;
        
        camera.position.x = car.position.x + Math.sin(gameState.cameraOrbitAngle) * orbitRadius;
        camera.position.z = car.position.z + Math.cos(gameState.cameraOrbitAngle) * orbitRadius;
        camera.position.y = car.position.y + orbitHeight;
        
        camera.lookAt(car.position);
    } else {
        // Chase camera (follows behind car)
        const cameraDistance = 30;
        const cameraHeight = 15;
        const cameraSmooth = 5.0;
        
        // Calculate target camera position based on car's facing direction
        const targetX = car.position.x - Math.sin(gameState.carRotation) * cameraDistance;
        const targetZ = car.position.z - Math.cos(gameState.carRotation) * cameraDistance;
        const targetY = car.position.y + cameraHeight;
        
        // Smooth camera movement
        camera.position.x += (targetX - camera.position.x) * cameraSmooth * deltaTime;
        camera.position.z += (targetZ - camera.position.z) * cameraSmooth * deltaTime;
        camera.position.y += (targetY - camera.position.y) * cameraSmooth * deltaTime;
        
        // Always look at car
        const lookAtTarget = new THREE.Vector3(
            car.position.x,
            car.position.y + 2,
            car.position.z
        );
        camera.lookAt(lookAtTarget);
        
        // Sync orbit angle with current camera angle for smooth transition to orbit
        const camToCar = new THREE.Vector3();
        camToCar.subVectors(camera.position, car.position);
        gameState.cameraOrbitAngle = Math.atan2(camToCar.x, camToCar.z);
    }
}

// ============================================================================
// PARTICLE SYSTEM (Drift Smoke)
// ============================================================================

function spawnDriftSmoke() {
    // Spawn smoke particles at rear wheels based on drift intensity
    const smokeIntensity = Math.abs(gameState.driftAngle) / 80;
    
    if (Math.random() < smokeIntensity * 0.5) {
        const particle = createSmokeParticle();
        
        // Position at rear of car (offset based on drift direction)
        const rearOffset = 2.5;
        const sideOffset = Math.sign(gameState.driftAngle) * 1.5;
        
        const particleX = car.position.x - Math.sin(car.rotation.y) * rearOffset + Math.cos(car.rotation.y) * sideOffset;
        const particleZ = car.position.z - Math.cos(car.rotation.y) * rearOffset - Math.sin(car.rotation.y) * sideOffset;
        
        particle.position.set(particleX, 0.2, particleZ);
        particle.userData.velocity = new THREE.Vector3(
            (Math.random() - 0.5) * 2,
            0.5,
            (Math.random() - 0.5) * 2
        );
        particle.userData.life = 1.0;
        particle.userData.maxLife = 1.0;
        
        scene.add(particle);
        smokeParticles.push(particle);
    }
}

function createSmokeParticle() {
    const geometry = new THREE.SphereGeometry(0.5, 8, 8);
    const material = new THREE.MeshBasicMaterial({ 
        color: 0xaaaaaa,
        transparent: true,
        opacity: 0.6
    });
    return new THREE.Mesh(geometry, material);
}

function updateSmokeParticles(deltaTime) {
    for (let i = smokeParticles.length - 1; i >= 0; i--) {
        const particle = smokeParticles[i];
        
        // Update life
        particle.userData.life -= deltaTime;
        
        if (particle.userData.life <= 0) {
            // Remove dead particle
            scene.remove(particle);
            smokeParticles.splice(i, 1);
            continue;
        }
        
        // Update position
        particle.position.add(particle.userData.velocity.clone().multiplyScalar(deltaTime));
        
        // Expand and fade
        const lifeRatio = particle.userData.life / particle.userData.maxLife;
        const scale = 1 + (1 - lifeRatio) * 2;
        particle.scale.set(scale, scale, scale);
        particle.material.opacity = lifeRatio * 0.6;
        
        // Slow down
        particle.userData.velocity.multiplyScalar(0.95);
    }
}

// ============================================================================
// UI UPDATES
// ============================================================================

function updateUI() {
    // Drift status
    const driftStatus = document.getElementById('drift-status');
    if (gameState.isDrifting || gameState.recoveryMode) {
        driftStatus.textContent = 'ON';
        driftStatus.classList.add('active');
    } else {
        driftStatus.textContent = 'OFF';
        driftStatus.classList.remove('active');
    }
    
    // Drift angle
    document.getElementById('drift-angle').textContent = 
        Math.round(gameState.driftAngle) + '°';
    
    // Speed
    document.getElementById('speed-value').textContent = 
        Math.round(Math.abs(gameState.speed));
    
    // Drift bar
    const absAngle = Math.abs(gameState.driftAngle);
    const maxAngle = 80;
    const barWidth = (absAngle / maxAngle) * 100;
    
    if (gameState.driftAngle < 0) {
        // Left drift
        document.getElementById('drift-bar-left').style.width = barWidth + '%';
        document.getElementById('drift-bar-right').style.width = '0%';
    } else if (gameState.driftAngle > 0) {
        // Right drift
        document.getElementById('drift-bar-right').style.width = barWidth + '%';
        document.getElementById('drift-bar-left').style.width = '0%';
    } else {
        // No drift
        document.getElementById('drift-bar-left').style.width = '0%';
        document.getElementById('drift-bar-right').style.width = '0%';
    }
}

// ============================================================================
// MAIN RENDER LOOP
// ============================================================================

function renderLoop() {
    requestAnimationFrame(renderLoop);
    
    const deltaTime = clock.getDelta();
    
    // Update drift physics
    updateDrift(deltaTime);
    
    // Update recovery (if in recovery mode)
    updateRecovery(deltaTime);
    
    // Update movement and steering
    updateMovement(deltaTime);
    
    // Update camera
    updateCamera(deltaTime);
    
    // Update particles
    updateSmokeParticles(deltaTime);
    
    // Update UI
    updateUI();
    
    // Render scene
    renderer.render(scene, camera);
}

// ============================================================================
// INITIALIZATION
// ============================================================================

function init() {
    initScene();
    setupInput();
    renderLoop();
}

// Start the game
init();
