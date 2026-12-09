import * as THREE from 'three';
import './style.css';

const sceneContainer = document.querySelector('#scene');
const speedReadout = document.querySelector('#speed');
const resetButton = document.querySelector('#reset');
const cameraToggleButton = document.querySelector('#camera-toggle');
const cameraPreview = document.querySelector('#camera-preview');
const cameraStatus = document.querySelector('#camera-status');
const loadedCars = new Map();
const carModels = {
  Digit1: {
    name: 'Miata',
    path: `${import.meta.env.BASE_URL}models/miata-mx5-na.glb`,
  },
  Digit2: {
    name: 'Onevia',
    path: `${import.meta.env.BASE_URL}models/nissan-onevia.glb`,
  },
  Digit3: {
    name: 'Supra',
    path: `${import.meta.env.BASE_URL}models/toyota-supra-mk4.glb`,
  },
};
const drivingKeys = [
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
];
const pressedKeys = new Set();
const clock = new THREE.Clock();

const scene = new THREE.Scene();
scene.background = new THREE.Color('#dce8e7');
scene.fog = new THREE.Fog('#dce8e7', 28, 115);

const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 180);
scene.add(camera);
const cameraOffset = new THREE.Vector3(0, 3.5, 7.5);
const cameraTargetOffset = new THREE.Vector3(0, 0.7, -0.5);
const desiredCameraPosition = new THREE.Vector3();
const desiredCameraTarget = new THREE.Vector3();
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
sceneContainer.appendChild(renderer.domElement);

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

const grid = new THREE.GridHelper(200, 80, '#738477', '#9baa91');
grid.position.y = 0.012;
grid.material.opacity = 0.36;
grid.material.transparent = true;
scene.add(grid);

const vehicle = new THREE.Group();
scene.add(vehicle);

const carHolder = new THREE.Group();
vehicle.add(carHolder);

let speed = 0;
const maxSpeed = 11;
const maxReverseSpeed = maxSpeed * 0.55;
const acceleration = 7;
const drag = 3.2;
const braking = 14;
const steeringSpeed = 1.65;
let carRequest = 0;
let carLoaderPromise;
let cameraStream;
let handLandmarker;
let cameraSteering = 0;
let cameraThrottle = 0;
let cameraBrake = false;
let lastVideoTime = -1;

function resizeScene() {
  const { width, height } = sceneContainer.getBoundingClientRect();
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
}

function resetVehicle() {
  vehicle.position.set(0, 0, 0);
  vehicle.rotation.set(0, 0, 0);
  speed = 0;
}

function prepareCar(car) {
  car.rotation.y = Math.PI;
  car.updateMatrixWorld(true);

  const originalBounds = new THREE.Box3().setFromObject(car);
  const originalSize = originalBounds.getSize(new THREE.Vector3());
  car.scale.set(
    1.85 / originalSize.x,
    1.35 / originalSize.y,
    4.4 / originalSize.z,
  );
  car.updateMatrixWorld(true);

  const bounds = new THREE.Box3().setFromObject(car);
  const center = bounds.getCenter(new THREE.Vector3());
  car.position.set(-center.x, -bounds.min.y, -center.z);

  car.traverse((part) => {
    if (part.isMesh) {
      part.castShadow = true;
      part.receiveShadow = true;
    }
  });
}

function showCar(car) {
  carHolder.clear();
  carHolder.add(car);
}

function getCarLoader() {
  if (!carLoaderPromise) {
    carLoaderPromise = import('three/addons/loaders/GLTFLoader.js')
      .then(({ GLTFLoader }) => new GLTFLoader());
  }

  return carLoaderPromise;
}

function selectCar(key) {
  const model = carModels[key];
  if (!model) return;

  const request = ++carRequest;
  const cachedCar = loadedCars.get(key);
  if (cachedCar) {
    showCar(cachedCar);
    return;
  }

  getCarLoader()
    .then((loader) => new Promise((resolve, reject) => {
      loader.load(model.path, resolve, undefined, reject);
    }))
    .then((gltf) => {
      const car = gltf.scene;
      prepareCar(car);
      loadedCars.set(key, car);

      if (request === carRequest) {
        showCar(car);
      }
    })
    .catch((error) => {
      console.error(`Could not load the ${model.name} model.`, error);
    });
}

async function createHandLandmarker() {
  const { FilesetResolver, HandLandmarker } =
    await import('@mediapipe/tasks-vision');
  const wasmPath = `${import.meta.env.BASE_URL}mediapipe/wasm`;
  const modelPath =
    `${import.meta.env.BASE_URL}models/hand_landmarker.task`;
  const fileset = await FilesetResolver.forVisionTasks(wasmPath, true);
  const options = {
    baseOptions: {
      modelAssetPath: modelPath,
      delegate: 'GPU',
    },
    runningMode: 'VIDEO',
    numHands: 1,
    minHandDetectionConfidence: 0.6,
    minTrackingConfidence: 0.5,
  };

  try {
    return await HandLandmarker.createFromOptions(fileset, options);
  } catch (gpuError) {
    console.warn('GPU hand tracking is unavailable; trying CPU.', gpuError);
    options.baseOptions.delegate = 'CPU';
    return HandLandmarker.createFromOptions(fileset, options);
  }
}

async function startWebcam() {
  cameraToggleButton.disabled = true;
  cameraStatus.textContent = 'REQUESTING CAMERA';

  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera access requires HTTPS or localhost.');
    }

    cameraStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: 'user',
        width: { ideal: 640 },
        height: { ideal: 480 },
      },
    });
    cameraPreview.srcObject = cameraStream;
    cameraPreview.hidden = false;
    await cameraPreview.play();

    cameraStatus.textContent = 'LOADING HAND TRACKER';
    handLandmarker = await createHandLandmarker();
    cameraToggleButton.textContent = 'STOP CAMERA';
    cameraStatus.textContent =
      'MOVE TO STEER · FINGERS GAS · FIST BRAKE';
  } catch (error) {
    stopWebcam();
    cameraStatus.textContent = error.name === 'NotAllowedError'
      ? 'CAMERA PERMISSION DENIED'
      : 'CAMERA ERROR';
    console.error('Could not start webcam controls.', error);
  } finally {
    cameraToggleButton.disabled = false;
  }
}

function stopWebcam() {
  cameraStream?.getTracks().forEach((track) => track.stop());
  cameraStream = undefined;

  if (handLandmarker) {
    handLandmarker.close();
    handLandmarker = undefined;
  }

  cameraPreview.pause();
  cameraPreview.srcObject = null;
  cameraPreview.hidden = true;
  cameraToggleButton.textContent = 'START CAMERA';
  cameraSteering = 0;
  cameraThrottle = 0;
  cameraBrake = false;
  lastVideoTime = -1;
}

function countExtendedFingers(landmarks) {
  const fingers = [
    [8, 6],
    [12, 10],
    [16, 14],
    [20, 18],
  ];

  return fingers.reduce((count, [tip, joint]) => (
    count + Number(landmarks[tip].y < landmarks[joint].y)
  ), 0);
}

function updateHandControls() {
  if (!handLandmarker || cameraPreview.readyState < 2) return;
  if (cameraPreview.currentTime === lastVideoTime) return;

  lastVideoTime = cameraPreview.currentTime;
  const result = handLandmarker.detectForVideo(
    cameraPreview,
    cameraPreview.currentTime * 1000,
  );
  const hand = result.landmarks[0];

  if (!hand) {
    cameraSteering = 0;
    cameraThrottle = 0;
    cameraBrake = false;
    cameraStatus.textContent = 'HAND NOT FOUND';
    return;
  }

  const palmX = [0, 5, 9, 13, 17]
    .reduce((total, point) => total + hand[point].x, 0) / 5;
  cameraSteering = THREE.MathUtils.clamp((0.5 - palmX) * 2.5, -1, 1);

  const fingerCount = countExtendedFingers(hand);
  cameraThrottle = fingerCount / 4;
  cameraBrake = fingerCount === 0;
  cameraStatus.textContent = cameraBrake
    ? 'FIST: BRAKE'
    : `${fingerCount} FINGERS: GAS`;
}

function handleKeyDown(event) {
  if (carModels[event.code]) {
    selectCar(event.code);
    return;
  }

  if (drivingKeys.includes(event.code)) {
    event.preventDefault();
    pressedKeys.add(event.code);
  }
}

function updateDriving(delta) {
  const keyboardForward =
    pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp');
  const reverse = pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown');
  const left = pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft');
  const right = pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight');

  if (cameraBrake) {
    speed = THREE.MathUtils.damp(speed, 0, braking, delta);
  } else if (keyboardForward || cameraThrottle > 0) {
    const throttle = Math.max(Number(keyboardForward), cameraThrottle);
    speed = Math.min(maxSpeed, speed + acceleration * throttle * delta);
  } else if (reverse) {
    speed = Math.max(-maxReverseSpeed, speed - acceleration * delta);
  } else {
    speed = THREE.MathUtils.damp(speed, 0, drag, delta);
  }

  const keyboardSteering = Number(right) - Number(left);
  const steering = THREE.MathUtils.clamp(
    keyboardSteering + cameraSteering,
    -1,
    1,
  );
  if (steering !== 0 && Math.abs(speed) > 0.08) {
    vehicle.rotation.y -= steering * steeringSpeed * delta * Math.sign(speed);
  }

  vehicle.translateZ(-speed * delta);
  speedReadout.textContent = String(Math.round(Math.abs(speed) * 3.6));
}

function updateCamera(delta) {
  desiredCameraPosition
    .copy(cameraOffset)
    .applyQuaternion(vehicle.quaternion)
    .add(vehicle.position);
  desiredCameraTarget
    .copy(cameraTargetOffset)
    .applyQuaternion(vehicle.quaternion)
    .add(vehicle.position);

  const followAmount = 1 - Math.exp(-6 * delta);
  camera.position.lerp(desiredCameraPosition, followAmount);
  camera.lookAt(desiredCameraTarget);
}

function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);

  if (handLandmarker) {
    try {
      updateHandControls();
    } catch (error) {
      stopWebcam();
      cameraStatus.textContent = 'HAND TRACKING ERROR';
      console.error('Webcam hand tracking failed.', error);
    }
  }

  updateDriving(delta);
  updateCamera(delta);
  renderer.render(scene, camera);
}

window.addEventListener('keydown', handleKeyDown);
window.addEventListener('keyup', (event) => pressedKeys.delete(event.code));
window.addEventListener('blur', () => pressedKeys.clear());
window.addEventListener('resize', resizeScene);
resetButton.addEventListener('click', resetVehicle);
cameraToggleButton.addEventListener('click', () => {
  if (cameraStream) {
    stopWebcam();
    cameraStatus.textContent = 'CAMERA OFF';
  } else {
    startWebcam();
  }
});
window.addEventListener('pagehide', stopWebcam);

// Add a model-selection menu later; for now, press 1, 2, or 3 to switch cars.
selectCar('Digit1');
resizeScene();
animate();
