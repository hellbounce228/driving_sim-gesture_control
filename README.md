# Box Drive — first prototype

A small first-person driving prototype for Verkefni 5. The scene is intentionally
simple: a colored box on a flat ground plane, with the camera attached to the
box.

## Run locally

1. Install [Node.js](https://nodejs.org/).
2. In this folder, run `npm install`.
3. Run `npm run dev` and open the local address printed in the terminal.

## Publish on GitHub Pages

The GitHub Actions workflow deploys the app when changes are pushed to `main`.
In the repository's **Settings → Pages**, set the source to **GitHub Actions**.
After pushing, check the **Actions** tab for deployment progress. The app URL
will be `https://hellbounce228.github.io/driving_sim-gesture_control/`.

## Controls

- **W / Up:** drive forward
- **S / Down:** reverse
- **A / Left** and **D / Right:** steer
- **Reset position:** return the box to the starting point

This is a first clear commit, not a finished game. The motion and environment
are deliberately basic; a next step could be adding a simple road or improving
the vehicle movement.

## Project report

- **Author:** add your name
- **Course:** FORR3FV05EU
- **School:** add your school
- **Libraries:** [Three.js](https://threejs.org/) and [Vite](https://vite.dev/)
- **Hosted app:** https://hellbounce228.github.io/driving_sim-gesture_control/
- **Screenshots / video:** add prototype images and an MP4 recording
