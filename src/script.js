// Game state
const gameState = {
    keys: {},
    driftMode: false,
    car: {
        position: { x: 0, y: 0.5, z: 0 },
        rotation: 0,
        velocity: { x: 0, z: 0 },
        speed: 0,
        driftAngle: 0
    },
    smokeParticles: []
};

// Constants
const ACCELERATION = 0.15;
const DRIFT_ACCELERATION = 0.045; // ~70% reduction
const MAX_SPEED = 0.5;
const FRICTION = 0.95;
const STEERING_SENSITIVITY = 0.03;
const DRIFT_STEERING_SENSITIVITY = 0.06; // Increased during drift
const DRIFT_SLIDE_OFFSET = 0.02; // Sideways drift amount
const DRIFT_RECOVERY = 0.92; // How quickly drift angle reduces when not drifting

// Initialize Three.js
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x222222);
scene.fog = new THREE.Fog(0x222222, 50, 200);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(0, 5, 10);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
document.getElementById('canvas-container').appendChild(renderer.domElement);

// Lighting
const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
scene.add(ambientLight);

const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
directionalLight.position.set(10, 20, 10);
directionalLight.castShadow = true;
directionalLight.shadow.mapSize.width = 2048;
directionalLight.shadow.mapSize.height = 2048;
scene.add(directionalLight);

// Ground plane
const groundGeometry = new THREE.PlaneGeometry(200, 200);
const groundMaterial = new THREE.MeshStandardMaterial({ 
    color: 0x333333,
    roughness: 0.8,
    metalness: 0.1
});
const ground = new THREE.Mesh(groundGeometry, groundMaterial);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Add grid helper for reference
const gridHelper = new THREE.GridHelper(200, 20, 0x444444, 0x222222);
scene.add(gridHelper);

// Car body (box)
const carBodyGeometry = new THREE.BoxGeometry(2, 0.8, 4);
const carBodyMaterial = new THREE.MeshStandardMaterial({ color: 0xff4444 });
const carBody = new THREE.Mesh(carBodyGeometry, carBodyMaterial);
carBody.position.y = 0.4;
carBody.castShadow = true;
carBody.receiveShadow = true;

// Car group
const carMesh = new THREE.Group();
carMesh.add(carBody);

// Wheels (cylinders)
const wheelGeometry = new THREE.CylinderGeometry(0.3, 0.3, 0.2, 16);
const wheelMaterial = new THREE.MeshStandardMaterial({ color: 0x222222 });
const wheels = [];

const wheelPositions = [
    { x: -0.7, z: 1.2 },  // Front left
    { x: 0.7, z: 1.2 },   // Front right
    { x: -0.7, z: -1.2 }, // Rear left
    { x: 0.7, z: -1.2 }   // Rear right
];

wheelPositions.forEach(pos => {
    const wheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(pos.x, 0.3, pos.z);
    wheel.castShadow = true;
    carMesh.add(wheel);
    wheels.push(wheel);
});

carMesh.position.set(gameState.car.position.x, gameState.car.position.y, gameState.car.position.z);
scene.add(carMesh);

// Smoke particle material
const smokeMaterial = new THREE.MeshBasicMaterial({ 
    color: 0x888888,
    transparent: true,
    opacity: 0.6
});

// Update UI
function updateUI() {
    const driftStatus = document.getElementById('drift-status');
    const speedValue = document.getElementById('speed-value');
    const angleValue = document.getElementById('angle-value');
    
    driftStatus.textContent = gameState.driftMode ? 'ON' : 'OFF';
    driftStatus.className = gameState.driftMode ? 'ui-value on' : 'ui-value';
    
    speedValue.textContent = gameState.car.speed.toFixed(2);
    
    const angleDeg = (gameState.car.driftAngle * 180 / Math.PI).toFixed(0);
    angleValue.textContent = `${angleDeg}°`;
}

// Input handling
window.addEventListener('keydown', (e) => {
    gameState.keys[e.key.toLowerCase()] = true;
    
    if (e.key === ' ') {
        e.preventDefault();
        gameState.driftMode = true;
    }
});

window.addEventListener('keyup', (e) => {
    if (e.key === ' ') {
        e.preventDefault();
        gameState.driftMode = false;
    }
    
    delete gameState.keys[e.key.toLowerCase()];
});

// Spawn smoke particle
function spawnSmoke(x, z, angle) {
    const smokeGeometry = new THREE.SphereGeometry(0.2, 8, 8);
    const smoke = new THREE.Mesh(smokeGeometry, smokeMaterial.clone());
    
    // Position behind car
    const offsetX = -Math.sin(angle) * 2;
    const offsetZ = -Math.cos(angle) * 2;
    
    smoke.position.set(x + offsetX, 0.3, z + offsetZ);
    smoke.scale.set(0.5, 0.5, 0.5);
    
    scene.add(smoke);
    
    gameState.smokeParticles.push({
        mesh: smoke,
        life: 1.0,
        velocity: {
            x: (Math.random() - 0.5) * 0.02,
            y: 0.01 + Math.random() * 0.01,
            z: (Math.random() - 0.5) * 0.02
        }
    });
}

// Update smoke particles
function updateSmoke() {
    for (let i = gameState.smokeParticles.length - 1; i >= 0; i--) {
        const particle = gameState.smokeParticles[i];
        particle.life -= 0.02;
        
        if (particle.life <= 0) {
            scene.remove(particle.mesh);
            particle.mesh.geometry.dispose();
            particle.mesh.material.dispose();
            gameState.smokeParticles.splice(i, 1);
            continue;
        }
        
        particle.mesh.position.x += particle.velocity.x;
        particle.mesh.position.y += particle.velocity.y;
        particle.mesh.position.z += particle.velocity.z;
        
        particle.mesh.material.opacity = particle.life * 0.6;
        particle.mesh.scale.multiplyScalar(1.02);
    }
}

// Game update loop
function update() {
    const car = gameState.car;
    const keys = gameState.keys;
    
    // Forward/backward movement
    let acceleration = 0;
    if (keys['w']) {
        acceleration = gameState.driftMode ? DRIFT_ACCELERATION : ACCELERATION;
    } else if (keys['s']) {
        acceleration = -(gameState.driftMode ? DRIFT_ACCELERATION : ACCELERATION);
    }
    
    // Steering
    let steering = 0;
    if (keys['a']) {
        steering = gameState.driftMode ? -DRIFT_STEERING_SENSITIVITY : -STEERING_SENSITIVITY;
    } else if (keys['d']) {
        steering = gameState.driftMode ? DRIFT_STEERING_SENSITIVITY : STEERING_SENSITIVITY;
    }
    
    // Apply rotation
    if (car.speed > 0.01 || car.speed < -0.01) {
        car.rotation += steering * Math.abs(car.speed) * 10;
    }
    
    // Calculate forward direction
    const forwardX = Math.sin(car.rotation);
    const forwardZ = Math.cos(car.rotation);
    
    // Apply acceleration
    car.velocity.x += forwardX * acceleration;
    car.velocity.z += forwardZ * acceleration;
    
    // Apply drift slide offset when in drift mode
    if (gameState.driftMode && car.speed > 0.05) {
        const sideX = Math.cos(car.rotation);
        const sideZ = -Math.sin(car.rotation);
        car.velocity.x += sideX * DRIFT_SLIDE_OFFSET * Math.abs(car.speed);
        car.velocity.z += sideZ * DRIFT_SLIDE_OFFSET * Math.abs(car.speed);
        
        // Update drift angle based on velocity vs forward direction
        const velAngle = Math.atan2(car.velocity.x, car.velocity.z);
        car.driftAngle = velAngle - car.rotation;
        
        // Spawn smoke occasionally
        if (Math.random() < 0.3) {
            spawnSmoke(car.position.x, car.position.z, car.rotation);
        }
    } else {
        // Gradually reduce drift angle when not drifting
        car.driftAngle *= DRIFT_RECOVERY;
    }
    
    // Apply friction
    car.velocity.x *= FRICTION;
    car.velocity.z *= FRICTION;
    
    // Limit speed
    const speed = Math.sqrt(car.velocity.x * car.velocity.x + car.velocity.z * car.velocity.z);
    if (speed > MAX_SPEED) {
        car.velocity.x = (car.velocity.x / speed) * MAX_SPEED;
        car.velocity.z = (car.velocity.z / speed) * MAX_SPEED;
    }
    
    car.speed = speed;
    
    // Update position
    car.position.x += car.velocity.x;
    car.position.z += car.velocity.z;
    
    // Update car mesh
    carMesh.position.set(car.position.x, car.position.y, car.position.z);
    carMesh.rotation.y = car.rotation;
    
    // Update wheel rotation (simple visual effect)
    wheels.forEach((wheel, index) => {
        wheel.rotation.x += car.speed * 5;
    });
    
    // Update camera to follow car
    const cameraDistance = 8;
    const cameraHeight = 4;
    const cameraOffsetX = -Math.sin(car.rotation) * cameraDistance;
    const cameraOffsetZ = -Math.cos(car.rotation) * cameraDistance;
    
    const targetX = car.position.x + cameraOffsetX;
    const targetZ = car.position.z + cameraOffsetZ;
    
    // Smooth camera follow
    camera.position.x += (targetX - camera.position.x) * 0.1;
    camera.position.z += (targetZ - camera.position.z) * 0.1;
    camera.position.y += (car.position.y + cameraHeight - camera.position.y) * 0.1;
    
    camera.lookAt(car.position.x, car.position.y + 1, car.position.z);
    
    // Update smoke
    updateSmoke();
    
    // Update UI
    updateUI();
}

// Animation loop
function animate() {
    requestAnimationFrame(animate);
    update();
    renderer.render(scene, camera);
}

// Handle window resize
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

// Start the game
animate();
