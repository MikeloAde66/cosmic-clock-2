import 'dotenv/config';
import WebSocket from 'ws';
import { AlpacaAdapter } from '../src/hardware/alpaca.adapter.js';

// Reuses the exact same AlpacaAdapter class the cloud service already
// uses — unchanged — just run here, on the machine that can actually see
// 127.0.0.1:11111 (or wherever your mount's Alpaca server really is),
// instead of inside the Render container (which never could).
const mount = new AlpacaAdapter(
  process.env.ALPACA_HOST || '127.0.0.1',
  Number(process.env.ALPACA_PORT) || 11111,
  Number(process.env.ALPACA_DEVICE_NUMBER) || 0
);

const TOKEN = process.env.AGENT_TOKEN;
if (!TOKEN) {
  console.error(
    '[local-agent] AGENT_TOKEN is not set. Pick a long, random string, put it in .env here as ' +
      'AGENT_TOKEN=..., and paste the same value into the app\'s "Connect Telescope" field.'
  );
  process.exit(1);
}

const CLOUD_SERVICE_URL = process.env.CLOUD_SERVICE_URL || 'https://star-tracker-pro-core.onrender.com';
const WS_URL = `${CLOUD_SERVICE_URL.replace(/^http/, 'ws')}/ws/agent?token=${encodeURIComponent(TOKEN)}`;

const RECONNECT_DELAY_MS = 3000;

async function handleCommand(type, payload) {
  switch (type) {
    case 'mount.slew':
      return mount.slewToTarget(payload.ra, payload.dec);
    case 'mount.abort':
      await mount.emergencyStop();
      return { status: 'STOPPED' };
    case 'mount.tracking':
      return mount.getTrackingStatus();
    default:
      throw new Error(`Unknown command type: ${type}`);
  }
}

function connect() {
  console.log(`[local-agent] Connecting to ${CLOUD_SERVICE_URL} ...`);
  const ws = new WebSocket(WS_URL);

  ws.on('open', () => {
    console.log('[local-agent] Connected and registered. Waiting for commands.');
  });

  ws.on('message', async (raw) => {
    let message;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (message.type === 'registered') {
      console.log(`[local-agent] Paired with token "${message.token}".`);
      return;
    }

    // Any other message is a command from the cloud service — execute it
    // against the real local mount and send the result (or error) back,
    // tagged with the same requestId so the server can match the reply
    // to the REST call that's waiting on it.
    const { requestId, type, payload } = message;
    if (requestId === undefined) return;

    try {
      const result = await handleCommand(type, payload ?? {});
      ws.send(JSON.stringify({ type: 'response', requestId, result }));
    } catch (err) {
      ws.send(JSON.stringify({ type: 'response', requestId, error: err.message }));
    }
  });

  ws.on('close', () => {
    console.log(`[local-agent] Disconnected. Reconnecting in ${RECONNECT_DELAY_MS / 1000}s...`);
    setTimeout(connect, RECONNECT_DELAY_MS);
  });

  ws.on('error', (err) => {
    console.error('[local-agent] Connection error:', err.message);
  });
}

connect();
