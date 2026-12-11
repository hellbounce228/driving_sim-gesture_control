# [Box Drive](https://hellbounce228.github.io/driving_sim-gesture_control/)


# Gesture-Controlled Driving Simulator

**Author:** Bohdan  
**Course:** FORR3FV05EU  
**School:** Tækniskólinn

## About the project

This is a small driving simulator with a third-person camera. You can drive using the keyboard, or turn on the webcam and use hand gestures

## How to use it

Open the web app: [Gesture-Controlled Driving Simulator](https://hellbounce228.github.io/driving_sim-gesture_control/)

- Use **WASD** or the **arrow keys** to drive
- Click **START CAMERA** and allow camera access to use hand controls
- Move your hand to steer, hold up fingers to accelerate, and make a fist to brake
- **1:** Miata
- **2:** Nissan Onevia
- **3:** Toyota Supra
- Use **RESET** to reset the car

## Photos and video

Add your own photos and a short MP4 video here. For example, save them in `docs/media/` and update these links:



![Using hand controls](media/preview.mov)
![How the game looks like](media/preview.png)


## Sources and tools

I got the 3D assets from Sketchfab

The project uses [Three.js](https://threejs.org/) for the 3D scene, [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker/web_js) for hand tracking, and [Vite](https://vite.dev/) to run and build the web app

## How I made it

I made the scene in Three.js and loaded the city and cars as 3D models. Keyboard controls handle normal driving. When I turn on the webcam, MediaPipe tracks my hand, and the simulator uses its movement and finger pose for steering, accelerating, and braking

One of the harder parts was optimizing the city model so it loads faster. I compressed it slighltly damaging the city geometry. I’m still working on making the camera movement feel smoother

## Result and what I’d do next

The result is a playable browser driving simulator with keyboard and hand-gesture controls. The camera movement still needs work, and I haven’t added the first-person view I originally wanted

If I keep working on it, I’d add a first-person driving view and animate the driver’s hands on the steering wheel based on my hand movements. I’d also keep improving the camera and test the controls on more devices

## run
1. Install [Node.js](https://nodejs.org/)
2. In this folder, run `npm install`
3. Run `npm run dev` and open the local address printed in the terminal
