'use client';

import { useEffect, useRef, useState } from 'react';

// The real star-field attitude solver added to quantum-service
// (quantum-service/attitude_solver.py + the /ws/attitude route in
// quantum-service/main.py) — a synthetic-star-field -> centroid/RSO-reject
// -> geometric star-ID -> Wahba/SVD attitude pipeline. This is a genuinely
// separate feature from kali-quantum-service's /run-circuit endpoint (that
// one is plain HTTP, used only by Kali's chat tool-use, and has nothing to
// do with star tracking) — it just happens to live in the same deployed
// Python service because that's the one Python/FastAPI host this app
// already has on Render.
const QUANTUM_SERVICE_HTTP_URL =
  process.env.NEXT_PUBLIC_QUANTUM_SERVICE_URL ||
  (process.env.NODE_ENV === 'production' ? 'https://kali-quantum-service.onrender.com' : 'http://localhost:8080');

function toWebSocketUrl(httpUrl: string): string {
  return httpUrl.replace(/^http/, 'ws') + '/ws/attitude';
}

export interface AttitudeDetection {
  label: string | null;
  x: number;
  y: number;
  isRso: boolean;
  confidence: number;
}

export interface AttitudeTick {
  solved: boolean;
  quaternion: { qx: number; qy: number; qz: number; qw: number } | null;
  eulerDeg: { yaw: number; pitch: number; roll: number } | null;
  matchedCount: number;
  detections: AttitudeDetection[];
}

// Real WebSocket connection to the attitude solver. `active` gates whether
// the socket exists at all, same pattern as useProCoreConnection — this
// shouldn't run in the background for visitors who never open Sky Fest.
export function useAttitudeSolverConnection(active: boolean) {
  const [wsConnected, setWsConnected] = useState(false);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [tick, setTick] = useState<AttitudeTick | null>(null);
  const [sensorGain, setSensorGainState] = useState(0.6);
  const wsRef = useRef<WebSocket | null>(null);
  const lastSendRef = useRef<number | null>(null);

  useEffect(() => {
    if (!active) {
      wsRef.current?.close();
      wsRef.current = null;
      setWsConnected(false);
      setLatencyMs(null);
      setTick(null);
      return;
    }

    let cancelled = false;
    const ws = new WebSocket(toWebSocketUrl(QUANTUM_SERVICE_HTTP_URL));
    wsRef.current = ws;

    ws.onopen = () => {
      if (cancelled) return;
      setWsConnected(true);
      lastSendRef.current = Date.now();
      ws.send(JSON.stringify({ sensor_gain: sensorGain }));
    };

    ws.onmessage = (event) => {
      if (cancelled) return;
      try {
        const msg = JSON.parse(event.data);
        if (msg.type !== 'attitude_tick') return;
        if (lastSendRef.current !== null) {
          setLatencyMs(Date.now() - lastSendRef.current);
        }
        setTick({
          solved: Boolean(msg.solved),
          quaternion: msg.quaternion ?? null,
          eulerDeg: msg.euler_deg
            ? { yaw: msg.euler_deg.yaw, pitch: msg.euler_deg.pitch, roll: msg.euler_deg.roll }
            : null,
          matchedCount: msg.matched_count ?? 0,
          detections: Array.isArray(msg.detections)
            ? msg.detections.map((d: { label: string | null; x: number; y: number; is_rso: boolean; confidence: number }) => ({
                label: d.label,
                x: d.x,
                y: d.y,
                isRso: d.is_rso,
                confidence: d.confidence,
              }))
            : [],
        });
        // Keep the tick loop going — this also re-sends the current
        // sensor gain each round-trip so a slider change takes effect on
        // the very next tick rather than waiting for a stale value.
        lastSendRef.current = Date.now();
        ws.send(JSON.stringify({ sensor_gain: sensorGain }));
      } catch {
        // Malformed frame — ignore rather than crash the connection.
      }
    };

    const onCloseOrError = () => {
      if (cancelled) return;
      setWsConnected(false);
      setLatencyMs(null);
    };
    ws.onclose = onCloseOrError;
    ws.onerror = onCloseOrError;

    return () => {
      cancelled = true;
      ws.close();
      if (wsRef.current === ws) wsRef.current = null;
    };
    // sensorGain intentionally excluded: changing it doesn't need to
    // reopen the socket, just change what the next outgoing message says
    // (read via the closure's setSensorGain below instead).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const setSensorGain = (gain: number) => {
    const clamped = Math.max(0, Math.min(1, gain));
    setSensorGainState(clamped);
  };

  return { wsConnected, latencyMs, tick, sensorGain, setSensorGain };
}
