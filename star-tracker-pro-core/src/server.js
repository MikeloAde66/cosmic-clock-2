import 'dotenv/config';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import { WebSocketServer } from 'ws';
import { AlpacaAdapter } from './hardware/alpaca.adapter.js';
import { routeIntent } from './voice/intent_router.js';
import {
  registerAgent,
  unregisterAgent,
  isAgentConnected,
  handleAgentResponse,
  sendCommandToAgent,
} from './hardware/agentRegistry.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 4000;

const mount = new AlpacaAdapter(
  process.env.ALPACA_HOST || '127.0.0.1',
  Number(process.env.ALPACA_PORT) || 11111,
  Number(process.env.ALPACA_DEVICE_NUMBER) || 0
);

const app = express();
app.use(express.json());
// Demo client (public/index.html) — speaks voice_status messages via the
// browser's own window.speechSynthesis, same pattern AiOneChat.tsx already
// uses in the main app. No server-side audio generation, no API key.
app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// ---------- Alpaca REST endpoints ----------

app.get('/api/mount/tracking', async (_req, res) => {
  try {
    const tracking = await mount.getTrackingStatus();
    res.json({ tracking });
  } catch (err) {
    res.status(502).json({ error: `Could not reach Alpaca mount: ${err.message}` });
  }
});

app.post('/api/mount/slew', async (req, res) => {
  const { ra, dec } = req.body ?? {};
  if (typeof ra !== 'number' || typeof dec !== 'number') {
    return res.status(400).json({ error: 'Body must include numeric ra (hours) and dec (degrees).' });
  }
  try {
    const result = await mount.slewToTarget(ra, dec);
    res.json({ status: 'SLEWING', ra, dec, result });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

app.post('/api/mount/abort', async (_req, res) => {
  try {
    await mount.emergencyStop();
    res.json({ status: 'STOPPED' });
  } catch (err) {
    res.status(502).json({ error: `Could not reach Alpaca mount: ${err.message}` });
  }
});

// ---------- Voice intent endpoint ----------

app.post('/api/voice/intent', async (req, res) => {
  const { query } = req.body ?? {};
  if (typeof query !== 'string' || !query.trim()) {
    return res.status(400).json({ error: 'Body must include a non-empty string "query".' });
  }
  try {
    const result = await routeIntent(query);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- Telemetry ingestion + broadcast ----------
// indi_listener.py POSTs each parsed INDI XML event here as it streams in,
// and intent_router.js POSTs stage-by-stage voice/status events as it
// drives the Alpaca adapter — both fan out to every connected WebSocket
// client. Kept as a plain HTTP hop (rather than a direct process pipe/
// socket) so the Python and Node sides stay independently runnable/
// testable.
app.post('/api/telemetry/indi', (req, res) => {
  broadcast('indi_telemetry', req.body ?? {});
  res.status(202).json({ received: true });
});

app.post('/api/telemetry/voice', (req, res) => {
  broadcast('voice_status', req.body ?? {});
  res.status(202).json({ received: true });
});

// ---------- Per-user paired agents (real mount control for anyone's own
// telescope, not just the one fixed ALPACA_HOST/PORT above) ----------
//
// A user generates/picks their own token (any string they also put in
// ../local-agent's config), pastes it into the "Connect Telescope" UI, and
// runs local-agent on the machine where their mount actually lives. That
// agent opens this outbound connection; the routes below then send it
// commands instead of reaching for the single global `mount` above. This
// is additive — the existing /api/mount/... routes and `mount` instance
// above are untouched and keep working for whatever already depends on
// them.
app.get('/api/agents/:token/status', (req, res) => {
  res.json({ connected: isAgentConnected(req.params.token) });
});

app.post('/api/agents/:token/mount/slew', async (req, res) => {
  const { ra, dec } = req.body ?? {};
  if (typeof ra !== 'number' || typeof dec !== 'number') {
    return res.status(400).json({ error: 'Body must include numeric ra (hours) and dec (degrees).' });
  }
  try {
    const result = await sendCommandToAgent(req.params.token, 'mount.slew', { ra, dec });
    res.json({ status: 'SLEWING', ra, dec, result });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

app.post('/api/agents/:token/mount/abort', async (req, res) => {
  try {
    await sendCommandToAgent(req.params.token, 'mount.abort', {});
    res.json({ status: 'STOPPED' });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

app.get('/api/agents/:token/mount/tracking', async (req, res) => {
  try {
    const tracking = await sendCommandToAgent(req.params.token, 'mount.tracking', {});
    res.json({ tracking });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

const server = http.createServer(app);
// noServer + manual dispatch below, rather than giving each
// WebSocketServer its own {server, path}: this `ws` version's path-based
// auto-attach doesn't support two instances sharing one http.Server (the
// first one 400s every upgrade request that isn't its own path, verified
// directly before making this change). Manual dispatch on the shared
// 'upgrade' event is the documented way around that. This does not change
// /ws/indi's behavior for any existing client — same path, same
// `wss.on('connection', ...)` handler below, same everything observable
// from outside; only the internal attachment mechanism changed.
const wss = new WebSocketServer({ noServer: true });
const agentWss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (pathname === '/ws/indi') {
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  } else if (pathname === '/ws/agent') {
    agentWss.handleUpgrade(req, socket, head, (ws) => agentWss.emit('connection', ws, req));
  } else {
    socket.destroy();
  }
});

agentWss.on('connection', (ws, req) => {
  // Token comes in as a query param (?token=...) on the agent's connect
  // URL — simple shared-secret pairing, no account system in this app to
  // hang anything richer off of. Treated as a bearer credential: anyone
  // who has the token can command that "slot", so a user picking a long,
  // random one (not e.g. their own name) is on them, same tradeoff as any
  // shared-secret pairing scheme.
  const url = new URL(req.url, 'http://localhost');
  const token = url.searchParams.get('token');
  if (!token) {
    ws.close(1008, 'Missing token');
    return;
  }

  registerAgent(token, ws);
  ws.send(JSON.stringify({ type: 'registered', token }));

  ws.on('message', (raw) => {
    let message;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (message.type === 'response') {
      handleAgentResponse(token, message);
    }
  });

  ws.on('close', () => unregisterAgent(token, ws));
  ws.on('error', () => unregisterAgent(token, ws));
});

function broadcast(type, event) {
  const payload = JSON.stringify({ type, ...event, ts: Date.now() });
  for (const client of wss.clients) {
    if (client.readyState === client.OPEN) {
      client.send(payload);
    }
  }
}

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'connected', message: 'Subscribed to INDI + voice telemetry.' }));
});

server.listen(PORT, () => {
  console.log(`[star-tracker-pro-core] REST + WS server listening on port ${PORT}`);
  console.log(`  REST:      http://localhost:${PORT}/api/mount/...`);
  console.log(`  WebSocket: ws://localhost:${PORT}/ws/indi`);
  console.log(`  Demo UI:   http://localhost:${PORT}/`);
});
