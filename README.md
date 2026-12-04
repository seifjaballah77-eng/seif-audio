# SEIF AUDIO — Visual Studio

A lightweight browser-based music visualizer editor. The first runnable foundation is intentionally dependency-free and uses the Web Audio API and Canvas 2D.

## Run
- Open the repository with GitHub Pages (publish from `main` / repository root).
- Or serve this folder with any static HTTP server. Audio analysis and offline caching work best on HTTPS or localhost.
- Open `index.html`, import an audio track, add a visual layer, and press Play.

## Included in this foundation
- Responsive dark editor workspace with stage, layer list, inspector and timeline shell.
- Audio import and playback using Web Audio API FFT/time-domain analysis.
- Audio-reactive bars, circular spectrum, waveform, particles and text layers.
- Canvas layer selection, drag, resize, rotate, Shift proportional resize/snapping (through `canvas-transform.js`).
- Color and intensity controls, layer visibility, object property inspector.
- Local browser autosave, project JSON save/open, PNG frame export.
- Basic scene list and markers.
- Service worker cache and web app manifest for an offline-capable app shell.

## Newly added audio-reactive controls
- Bass pulse/zoom, beat shake, bounce and beat flash controls.
- Neon glow, grayscale and warm tone looks, soft fog, ember ambience and optional ambient flash.
- Arc/circular, horizontal and mirrored spectrum visualizers.
- Playback speed, low-shelf bass boost, echo/reverb send, editable caption overlay and automatic caption contrast.
- Effect settings are stored with the project JSON.

## Current scope
This is the first functional foundation, not the finished full editor. Video/MP4 export with mixed audio, multitrack audio mixer, keyframe animation, motion paths, advanced effects, masks, lyric/SRT workflow, 3D tools, undo/redo history and template packs are not implemented yet. The current export button exports a PNG frame; project save exports a `.seifaudio` JSON file.

## Files
- `index.html` — app entry point
- `styles.css` — UI
- `core.js` — project/layer state
- `audio-engine.js` — Web Audio analysis
- `visualizer-engine.js` — audio-reactive rendering
- `canvas-transform.js` — pointer-based object transforms
- `app.js` — UI wiring and project actions
- `sw.js` / `manifest.webmanifest` — offline shell and install metadata
