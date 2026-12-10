import * as THREE from 'three';
import './style.css';

const sceneElement = document.querySelector('#scene');
const speedElement = document.querySelector('#speed');
const resetButton = document.querySelector('#reset');
const cameraButton = document.querySelector('#camera-toggle');
const cameraPreview = document.querySelector('#camera-preview');
const cameraStatus = document.querySelector('#camera-status');

const cars = {
  Digit1: { name: 'Miata', file: 'miata-mx5-na.glb' },
  Digit2: { name: 'Onevia', file: 'nissan-onevia.glb' },
  Digit3: { name: 'Supra', file: 'toyota-supra-mk4.glb' },
};
const drivingKeys = new Set(
  'KeyW KeyA KeyS KeyD ArrowUp ArrowDown ArrowLeft ArrowRight'.split(' '),
);
const keysDown = new Set();
const loadedCars = new Map();
const clock = new THREE.Clock();

const scene = new THREE.Scene();
scene.background = new THREE.Color('#dce8e7');
scene.fog = new THREE.Fog('#dce8e7', 28, 115);

const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 180);
scene.add(camera);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
sceneElement.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight('#ffffff', '#82958e', 2.1));

const sunlight = new THREE.DirectionalLight('#fff4db', 2.3);
sunlight.position.set(-8, 15, 7);
sunlight.castShadow = true;
sunlight.shadow.mapSize.set(1024, 1024);
scene.add(sunlight);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(240, 240),
  new THREE.MeshStandardMaterial({ color: '#b8c5a5', roughness: 1 }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const gridPositions = [];
const gridSize = 200;
const gridDivisions = 80;
const gridSpacing = gridSize / gridDivisions;
const gridLineWidth = 0.045;
const gridStart = -gridSize / 2;
const gridEnd = gridSize / 2;

for (let i = 0; i <= gridDivisions; i++) {
  const position = gridStart + i * gridSpacing;
  const halfWidth = gridLineWidth / 2;

  gridPositions.push(
    position - halfWidth, 0.02, gridStart,
    position + halfWidth, 0.02, gridStart,
    position + halfWidth, 0.02, gridEnd,
    position - halfWidth, 0.02, gridStart,
    position + halfWidth, 0.02, gridEnd,
    position - halfWidth, 0.02, gridEnd,
    gridStart, 0.02, position - halfWidth,
    gridEnd, 0.02, position - halfWidth,
    gridEnd, 0.02, position + halfWidth,
    gridStart, 0.02, position - halfWidth,
    gridEnd, 0.02, position + halfWidth,
    gridStart, 0.02, position + halfWidth,
  );
}

const gridGeometry = new THREE.BufferGeometry();
gridGeometry.setAttribute(
  'position',
  new THREE.Float32BufferAttribute(gridPositions, 3),
);
const grid = new THREE.Mesh(
  gridGeometry,
  new THREE.MeshBasicMaterial({
    color: '#59634f',
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
  }),
);
scene.add(grid);

const car = new THREE.Group();
scene.add(car);
const carModel = new THREE.Group();
car.add(carModel);

const cameraOffset = new THREE.Vector3(0, 3.5, 7.5);
const cameraTargetOffset = new THREE.Vector3(0, 0.7, -0.5);
const cameraPosition = new THREE.Vector3();
const cameraTarget = new THREE.Vector3();

let speed = 0;
let cameraSide = 0;
let carRequest = 0;
let cameraStream;
let handTracker;
let handSteering = 0;
let handThrottle = 0;
let handBrake = false;
let lastVideoTime = -1;

const maxSpeed = 11;
const maxReverseSpeed = maxSpeed * 0.55;
const acceleration = 7;
const drag = 3.2;
const braking = 14;
const steeringSpeed = 1.65;

function resizeScene() {
  const { width, height } = sceneElement.getBoundingClientRect();
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
}

function resetCar() {
  car.position.set(0, 0, 0);
  car.rotation.set(0, 0, 0);
  speed = 0;
}

function fitCar(model) {
  model.rotation.y = Math.PI;
  model.updateMatrixWorld(true);

  const size = new THREE.Box3()
    .setFromObject(model)
    .getSize(new THREE.Vector3());
  model.scale.set(1.85 / size.x, 1.35 / size.y, 4.4 / size.z);
  model.updateMatrixWorld(true);

  const bounds = new THREE.Box3().setFromObject(model);
  const center = bounds.getCenter(new THREE.Vector3());
  model.position.set(-center.x, -bounds.min.y, -center.z);

  model.traverse((part) => {
    if (part.isMesh) {
      part.castShadow = true;
      part.receiveShadow = true;
    }
  });
}

async function selectCar(key) {
  const modelInfo = cars[key];
  if (!modelInfo) return;

  const request = ++carRequest;
  try {
    let model = loadedCars.get(key);
    if (!model) {
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
      const gltf = await new GLTFLoader().loadAsync(
        `${import.meta.env.BASE_URL}models/${modelInfo.file}`,
      );
      model = gltf.scene;
      fitCar(model);
      loadedCars.set(key, model);
    }

    if (request === carRequest) {
      carModel.clear();
      carModel.add(model);
    }
  } catch (error) {
    console.error(`Could not load the ${modelInfo.name} model.`, error);
  }
}

async function createHandTracker() {
  const { FilesetResolver, HandLandmarker } =
    await import('@mediapipe/tasks-vision');
  const base = import.meta.env.BASE_URL;
  const vision = await FilesetResolver.forVisionTasks(
    `${base}mediapipe/wasm`,
  );
  const options = {
    baseOptions: {
      modelAssetPath: `${base}models/hand_landmarker.task`,
      delegate: 'GPU',
    },
    runningMode: 'VIDEO',
    numHands: 1,
  };

  try {
    return await HandLandmarker.createFromOptions(vision, options);
  } catch (error) {
    console.warn('GPU hand tracking failed; trying CPU.', error);
    options.baseOptions.delegate = 'CPU';
    return HandLandmarker.createFromOptions(vision, options);
  }
}

function cameraErrorMessage(error, loadingTracker) {
  if (loadingTracker) return 'HAND TRACKER FAILED TO LOAD';
  if (error.name === 'NotAllowedError') return 'ALLOW CAMERA PERMISSION';
  if (error.name === 'NotFoundError') return 'NO CAMERA FOUND';
  if (error.name === 'NotReadableError') return 'CAMERA IS IN USE';
  if (error.message.includes('requires HTTPS')) return 'USE HTTPS OR LOCALHOST';
  return `CAMERA ERROR: ${error.name || error.message}`;
}

async function startCamera() {
  cameraButton.disabled = true;
  cameraStatus.textContent = 'REQUESTING CAMERA';
  cameraStatus.removeAttribute('title');
  let loadingTracker = false;

  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera access requires HTTPS or localhost.');
    }

    cameraStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user' },
    });
    cameraPreview.srcObject = cameraStream;
    cameraPreview.hidden = false;
    await cameraPreview.play();

    cameraStatus.textContent = 'LOADING HAND TRACKER';
    loadingTracker = true;
    handTracker = await createHandTracker();
    cameraButton.textContent = 'STOP CAMERA';
    cameraStatus.textContent = 'MOVE TO STEER · FINGERS GAS · FIST BRAKE';
  } catch (error) {
    stopCamera();
    cameraStatus.textContent = cameraErrorMessage(error, loadingTracker);
    cameraStatus.title = error.message || String(error);
    console.error('Could not start webcam controls.', error);
  } finally {
    cameraButton.disabled = false;
  }
}

function stopCamera() {
  cameraStream?.getTracks().forEach((track) => track.stop());
  cameraStream = undefined;
  handTracker?.close();
  handTracker = undefined;
  cameraPreview.pause();
  cameraPreview.srcObject = null;
  cameraPreview.hidden = true;
  cameraButton.textContent = 'START CAMERA';
  handSteering = 0;
  handThrottle = 0;
  handBrake = false;
  lastVideoTime = -1;
}

function countFingers(hand) {
  const fingerJoints = [[8, 6], [12, 10], [16, 14], [20, 18]];
  return fingerJoints.filter(([tip, joint]) => (
    hand[tip].y < hand[joint].y
  )).length;
}

function updateHandControls() {
  if (!handTracker || cameraPreview.readyState < 2) return;
  if (cameraPreview.currentTime === lastVideoTime) return;

  lastVideoTime = cameraPreview.currentTime;
  const result = handTracker.detectForVideo(
    cameraPreview,
    cameraPreview.currentTime * 1000,
  );
  const hand = result.landmarks[0];

  if (!hand) {
    handSteering = 0;
    handThrottle = 0;
    handBrake = false;
    cameraStatus.textContent = 'HAND NOT FOUND';
    return;
  }

  const palmX = [0, 5, 9, 13, 17]
    .reduce((sum, point) => sum + hand[point].x, 0) / 5;
  handSteering = THREE.MathUtils.clamp((0.5 - palmX) * 2.5, -1, 1);

  const fingers = countFingers(hand);
  handThrottle = fingers / 4;
  handBrake = fingers === 0;
  cameraStatus.textContent = handBrake ? 'FIST: BRAKE' : `${fingers} FINGERS: GAS`;
}

function updateDriving(delta) {
  const forward = keysDown.has('KeyW') || keysDown.has('ArrowUp');
  const reverse = keysDown.has('KeyS') || keysDown.has('ArrowDown');
  const left = keysDown.has('KeyA') || keysDown.has('ArrowLeft');
  const right = keysDown.has('KeyD') || keysDown.has('ArrowRight');

  if (handBrake) {
    speed = THREE.MathUtils.damp(speed, 0, braking, delta);
  } else if (forward || handThrottle) {
    const throttle = Math.max(Number(forward), handThrottle);
    speed = Math.min(maxSpeed, speed + acceleration * throttle * delta);
  } else if (reverse) {
    speed = Math.max(-maxReverseSpeed, speed - acceleration * delta);
  } else {
    speed = THREE.MathUtils.damp(speed, 0, drag, delta);
  }

  const keyboardSteering = Number(right) - Number(left);
  const steering = THREE.MathUtils.clamp(
    keyboardSteering + handSteering,
    -1,
    1,
  );
  if (steering && Math.abs(speed) > 0.08) {
    car.rotation.y -= steering * steeringSpeed * delta * Math.sign(speed);
  }

  car.translateZ(-speed * delta);
  speedElement.textContent = String(Math.round(Math.abs(speed) * 3.6));
  return steering;
}

function updateCamera(delta, steering) {
  cameraSide = THREE.MathUtils.damp(cameraSide, steering * 2.5, 3, delta);
  cameraPosition.copy(cameraOffset);
  cameraPosition.x += cameraSide;
  cameraPosition.applyQuaternion(car.quaternion).add(car.position);
  cameraTarget
    .copy(cameraTargetOffset)
    .applyQuaternion(car.quaternion)
    .add(car.position);

  camera.position.lerp(cameraPosition, 1 - Math.exp(-6 * delta));
  camera.lookAt(cameraTarget);
}

function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);

  if (handTracker) {
    try {
      updateHandControls();
    } catch (error) {
      stopCamera();
      cameraStatus.textContent = 'HAND TRACKING ERROR';
      console.error('Webcam hand tracking failed.', error);
    }
  }

  const steering = updateDriving(delta);
  updateCamera(delta, steering);
  renderer.render(scene, camera);
}

window.addEventListener('keydown', (event) => {
  if (cars[event.code]) {
    selectCar(event.code);
  } else if (drivingKeys.has(event.code)) {
    event.preventDefault();
    keysDown.add(event.code);
  }
});
window.addEventListener('keyup', (event) => keysDown.delete(event.code));
window.addEventListener('blur', () => keysDown.clear());
window.addEventListener('resize', resizeScene);
window.addEventListener('pagehide', stopCamera);
resetButton.addEventListener('click', resetCar);
cameraButton.addEventListener('click', () => {
  if (cameraStream) {
    stopCamera();
    cameraStatus.textContent = 'CAMERA OFF';
  } else {
    startCamera();
  }
});

// Add a model-selection menu later; for now, press 1, 2, or 3 to switch cars
selectCar('Digit1');
resizeScene();
animate();
