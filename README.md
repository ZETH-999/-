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

## Limits
Netflix/Disney+ cannot be embedded. Rooms live in memory (gone on restart, or after 1 h empty). No webcam/voice yet.
