# وقت العرض · Waqt Alared

Watch YouTube and video/audio files together, in sync. No account, no ads. Arabic (RTL) + English.

## Run it (nothing to install)
    node server.js          # then open http://localhost:3000

Needs Node 18+. The built site is already in `public/`. Friends on the same Wi-Fi can open `http://YOUR-IP:3000`.

## Change the code
    npm install             # react, react-dom, esbuild
    npm run build           # bundles src/ -> public/app.js

## How it works
- `server.js` – zero-dependency Node server: serves the site and keeps rooms in memory (Server-Sent Events down, small POSTs up).
- `src/core.js` – room rules shared by server and browser (play/pause/seek, queue, chat, host lock).
- `src/transport.js` – talks to the server; if none is found it falls back to **demo mode** (tabs of one browser sync through BroadcastChannel).
- `src/Player.jsx` – YouTube + HTML5 player adapters and the drift-correcting sync loop.
- `src/Landing.jsx`, `src/Room.jsx`, `src/i18n.jsx` – pages and all EN/AR text.

## Put it online
Netlify cannot run this server (it needs a long-lived connection). Deploy the folder to Render, Railway or Fly.io as a Node web service with start command `node server.js`. It uses `PORT` automatically.

## Screen sharing
Anyone can press **Share screen** in a room (desktop browsers). The sharer's browser sends the screen straight to each viewer (WebRTC); the server only relays the connection setup. `src/screenshare.js` has the logic, `src/ScreenStage.jsx` the viewer screen. For viewers on strict networks, add a TURN server via `window.WAQT_ICE` (see the top of `screenshare.js`).

## Voice chat
Press **Join voice** in a room (up to 8 people). Audio goes directly between browsers (WebRTC), with echo cancellation, noise suppression and auto gain. You get speaking indicators, mute (visible to everyone), per-person volume, microphone choice with a level meter, push-to-talk (hold V) and "lower the video while people talk". Code: `src/voice.js` (engine) and `src/VoiceDock.jsx` (screen). Needs HTTPS (Render provides it) and, like screen sharing, a TURN relay on some networks.

## TURN relay (when screen sharing does not reach some viewers)
Direct connections fail on many mobile/home networks. Add a TURN server by setting these environment variables on your host (Render: Environment tab):
`TURN_URLS` (comma separated, e.g. `turn:global.relay.metered.ca:80,turns:global.relay.metered.ca:443?transport=tcp`), `TURN_USERNAME`, `TURN_CREDENTIAL`.
The site picks them up from `/api/ice` automatically.

## Limits
Netflix/Disney+ cannot be embedded. Rooms live in memory (gone on restart, or after 1 h empty). Screen sharing works well for about 3–6 viewers, shows black for Netflix/Disney+ (DRM), and needs a Chrome/Edge tab share for sound.

## Font & footer
The whole site uses **Tajawal** (Google Fonts link in `public/index.html`; self-host files in `public/fonts/` for offline use). Every page ends with «صنع بحب من قبل احمد» (`src/Footer.jsx`).

## Voice & screen share need HTTPS
Browsers only allow microphone and screen capture on `https://` or `http://localhost`. Over plain `http://192.168.x.x` the site shows a clear message instead.
