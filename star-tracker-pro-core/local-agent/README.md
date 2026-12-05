# Star Tracker Local Agent

Run this on the same computer/network as your real telescope mount's
Alpaca server (or wherever it's reachable from). It's what lets the web
app actually slew your mount, even though the web app runs in the cloud
and your mount is on your home network.

## Why this exists

ASCOM Alpaca is a local-network protocol — your mount's Alpaca server
listens on your own LAN, not the public internet. A cloud server (where
the web app's backend runs) has no way to reach into your home network to
find it. This agent flips the direction: it runs on your machine, where it
*can* see your mount, and opens an **outbound** connection to the cloud
service. The web app sends commands down that already-open connection
instead of trying to reach in — so nothing on your router needs to be
opened or forwarded, and your mount's Alpaca server is never exposed to
the internet.

## Setup

1. Install dependencies:
   ```bash
   cd star-tracker-pro-core/local-agent
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in:
   - `AGENT_TOKEN` — a long, random string (`openssl rand -hex 24`). This
     is what pairs your agent with your session in the web app — treat it
     like a password. Paste the exact same value into the app's
     "Connect Telescope" field.
   - `ALPACA_HOST` / `ALPACA_PORT` — leave as the defaults
     (`127.0.0.1:11111`) unless your mount's Alpaca server runs somewhere
     else on your network.
3. Start it:
   ```bash
   npm start
   ```
   Leave this running while you want to control your mount from the app.
   It reconnects automatically if your connection drops.

## What it does and doesn't do

- It only executes mount commands (slew, abort, tracking status) sent
  from the cloud service for *your* token — it has no server of its own
  and accepts no inbound connections.
- It reuses the exact same `AlpacaAdapter` the main service uses, so
  behavior matches exactly; this isn't a reimplementation.
- If this isn't running, the app will correctly show "no agent connected"
  for your token rather than silently failing.
