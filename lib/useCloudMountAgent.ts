'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

// Same URL resolution as useProCoreConnection.ts/app/(standalone)/pro-core's
// iframe embed — star-tracker-pro-core has no public deployment guarantee
// beyond this, so every place that points at it stays consistent.
const PRO_CORE_HTTP_URL =
  process.env.NEXT_PUBLIC_PRO_CORE_URL ||
  (process.env.NODE_ENV === 'production' ? 'https://star-tracker-pro-core.onrender.com' : 'http://localhost:4000');

const TOKEN_STORAGE_KEY = 'cosmicClock.cloudMountAgentToken';
const STATUS_POLL_MS = 4000;

export type CloudMountAgentStatus = 'no-token' | 'checking' | 'connected' | 'disconnected';

// Real mount control for a telescope on the USER'S OWN network, reached via
// the local-agent process they run there (star-tracker-pro-core/local-agent)
// and its outbound /ws/agent connection to this cloud service — NOT the
// same thing as useTelescopeConnection's direct Web Serial/Bluetooth link to
// a mount plugged into the browser's own machine. Both are real, both stay;
// this one exists for the case the other can't cover (controlling a mount
// from a phone/browser that isn't physically connected to it).
//
// Deliberately exposes only what the real Alpaca adapter the agent drives
// can actually report: a connected/disconnected status, a last-commanded
// tracking boolean (no RA/Dec read-back exists in that adapter — see
// star-tracker-pro-core/src/hardware/alpaca.adapter.js), and real
// success/error results from each command. Nothing here is a fabricated
// position or ETA.
export function useCloudMountAgent(active: boolean) {
  const [token, setTokenState] = useState('');
  const [status, setStatus] = useState<CloudMountAgentStatus>('no-token');
  const [tracking, setTracking] = useState<boolean | null>(null);
  const [slewing, setSlewing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Token is a bearer-style pairing secret the user also puts in their
  // local-agent's .env — persisted so they don't have to re-paste it every
  // visit, same convenience as a remembered Wi-Fi password, same caveat
  // (anyone with the token and this cloud URL can command that one mount).
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(TOKEN_STORAGE_KEY);
      if (saved) setTokenState(saved);
    } catch {
      // localStorage unavailable (private browsing, etc.) — fall back to
      // an in-memory token for this session only.
    }
  }, []);

  const setToken = useCallback((value: string) => {
    setTokenState(value);
    setStatus(value ? 'checking' : 'no-token');
    setTracking(null);
    setErrorMessage(null);
    try {
      if (value) window.localStorage.setItem(TOKEN_STORAGE_KEY, value);
      else window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      // Same private-browsing fallback as above.
    }
  }, []);

  const checkStatus = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${PRO_CORE_HTTP_URL}/api/agents/${encodeURIComponent(token)}/status`);
      const data = await res.json();
      setStatus(data.connected ? 'connected' : 'disconnected');
      setLastCheckedAt(Date.now());
    } catch {
      setStatus('disconnected');
      setLastCheckedAt(Date.now());
    }
  }, [token]);

  useEffect(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    if (!active || !token) return;
    checkStatus();
    pollRef.current = setInterval(checkStatus, STATUS_POLL_MS);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = null;
    };
  }, [active, token, checkStatus]);

  const slewTo = useCallback(
    async (raHours: number, decDeg: number) => {
      if (!token) return;
      setSlewing(true);
      setErrorMessage(null);
      try {
        const res = await fetch(`${PRO_CORE_HTTP_URL}/api/agents/${encodeURIComponent(token)}/mount/slew`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ra: raHours, dec: decDeg }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Slew command failed.');
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Slew command failed.');
      } finally {
        setSlewing(false);
      }
    },
    [token]
  );

  const abort = useCallback(async () => {
    if (!token) return;
    setErrorMessage(null);
    try {
      const res = await fetch(`${PRO_CORE_HTTP_URL}/api/agents/${encodeURIComponent(token)}/mount/abort`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Abort command failed.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Abort command failed.');
    }
  }, [token]);

  const refreshTracking = useCallback(async () => {
    if (!token) return;
    setErrorMessage(null);
    try {
      const res = await fetch(`${PRO_CORE_HTTP_URL}/api/agents/${encodeURIComponent(token)}/mount/tracking`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not read tracking status.');
      setTracking(Boolean(data.tracking));
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not read tracking status.');
      setTracking(null);
    }
  }, [token]);

  return {
    token,
    setToken,
    status,
    tracking,
    slewing,
    errorMessage,
    lastCheckedAt,
    slewTo,
    abort,
    refreshTracking,
  };
}

export type CloudMountAgentConnection = ReturnType<typeof useCloudMountAgent>;
