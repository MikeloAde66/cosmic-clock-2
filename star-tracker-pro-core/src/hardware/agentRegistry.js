// Registry of connected local agents — one per paired user's home
// network. This is the piece that was missing before: a cloud server
// can't reach into a user's LAN to find their mount, so instead each
// user's own machine runs ../../local-agent (a small script that wraps
// the same AlpacaAdapter class server.js already uses) and opens an
// OUTBOUND WebSocket connection to this service. The cloud side never
// initiates a connection to the user — it only ever sends a command down
// an already-open socket the user's agent started, so nothing on the
// user's network needs a public port or any inbound exposure.
//
// This is additive and does not touch the existing single global `mount`
// in server.js/intent_router.js — those keep working exactly as before
// for whoever was relying on that one-fixed-mount setup. This registry is
// a second, parallel path for per-user pairing, reached through the new
// /api/agents/:token/... routes and the new /ws/agent endpoint.

const agents = new Map(); // token -> { ws, pending: Map<requestId, {resolve, reject, timeout}> }

let nextRequestId = 1;

export function registerAgent(token, ws) {
  // A reconnecting agent replaces its own prior entry; this does not
  // affect any other token's entry.
  const existing = agents.get(token);
  if (existing && existing.ws !== ws && existing.ws.readyState === existing.ws.OPEN) {
    existing.ws.close();
  }
  agents.set(token, { ws, pending: new Map() });
}

export function unregisterAgent(token, ws) {
  const entry = agents.get(token);
  if (entry && entry.ws === ws) {
    for (const { reject, timeout } of entry.pending.values()) {
      clearTimeout(timeout);
      reject(new Error('Agent disconnected before responding.'));
    }
    agents.delete(token);
  }
}

export function isAgentConnected(token) {
  const entry = agents.get(token);
  return Boolean(entry && entry.ws.readyState === entry.ws.OPEN);
}

export function handleAgentResponse(token, message) {
  const entry = agents.get(token);
  if (!entry) return;
  const pending = entry.pending.get(message.requestId);
  if (!pending) return;
  clearTimeout(pending.timeout);
  entry.pending.delete(message.requestId);
  if (message.error) {
    pending.reject(new Error(message.error));
  } else {
    pending.resolve(message.result);
  }
}

const COMMAND_TIMEOUT_MS = 10_000;

// Sends a command down the paired agent's already-open socket and waits
// for its response. Throws if no agent is currently connected for this
// token, or if it doesn't respond in time.
export function sendCommandToAgent(token, type, payload) {
  const entry = agents.get(token);
  if (!entry || entry.ws.readyState !== entry.ws.OPEN) {
    return Promise.reject(new Error('No agent is currently connected for this token.'));
  }
  const requestId = nextRequestId++;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      entry.pending.delete(requestId);
      reject(new Error('Agent did not respond in time.'));
    }, COMMAND_TIMEOUT_MS);
    entry.pending.set(requestId, { resolve, reject, timeout });
    entry.ws.send(JSON.stringify({ type, requestId, payload }));
  });
}
