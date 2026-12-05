'use client';

import React, { useState } from 'react';
import { Loader2, Radio, Satellite, Square } from 'lucide-react';
import type { CloudMountAgentConnection } from '@/lib/useCloudMountAgent';

// Companion to TelescopeConnectPanel (Web Serial/Bluetooth, mount plugged
// into THIS browser's machine) — this one is for a mount on the user's own
// home network, reached through the local-agent process they run there.
// Separate UI on purpose: different transport, different setup step (run
// local-agent + paste its token), shouldn't be conflated with "Connect
// Telescope"'s USB/Bluetooth/Simulator flow.
export default function CloudMountAgentPanel({ connection }: { connection: CloudMountAgentConnection }) {
  const [open, setOpen] = useState(false);
  const [raInput, setRaInput] = useState('12.00');
  const [decInput, setDecInput] = useState('45.00');
  const { token, setToken, status, tracking, slewing, errorMessage, slewTo, abort, refreshTracking } = connection;

  const isConnected = status === 'connected';

  return (
    <div className="w-full">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center gap-1.5 px-3 py-1 text-[10px] font-mono uppercase tracking-wide rounded-full border transition ${
          isConnected ? 'border-emerald-400 bg-emerald-500/10 text-emerald-300' : 'border-slate-700 text-slate-400 hover:border-slate-500'
        }`}
      >
        <Satellite className="w-3 h-3" />
        {status === 'checking'
          ? 'Mount Agent: Checking…'
          : isConnected
            ? 'Mount Agent: Online'
            : status === 'disconnected'
              ? 'Mount Agent: Offline'
              : 'Connect via Agent'}
      </button>

      {open && (
        <div className="mt-2 p-3 space-y-3 border rounded-lg border-emerald-500/20 bg-black/30">
          <div className="space-y-1">
            <span className="text-[9px] font-mono uppercase tracking-widest text-slate-500">Pairing Token</span>
            <input
              type="text"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Paste the token from your local-agent .env"
              className="w-full bg-slate-900/90 text-emerald-300 text-[10px] font-mono border border-slate-700/80 rounded px-2 py-1.5 placeholder:text-slate-600"
            />
            <p className="font-mono text-[10px] text-slate-600">
              Run <code className="text-slate-500">star-tracker-pro-core/local-agent</code> on the machine your mount is actually
              connected to, with this same token in its <code className="text-slate-500">AGENT_TOKEN</code> env var. It opens the
              connection to this service — nothing on your network needs to be exposed.
            </p>
          </div>

          {!token ? null : status === 'checking' ? (
            <p className="flex items-center gap-1.5 font-mono text-[10px] text-slate-400">
              <Loader2 className="w-3 h-3 animate-spin" /> Checking for your agent…
            </p>
          ) : !isConnected ? (
            <p className="font-mono text-[10px] text-amber-400">
              No agent is connected for this token yet. Start local-agent, then this updates automatically.
            </p>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between p-2 border rounded border-emerald-500/10 bg-emerald-500/5">
                <div className="font-mono text-[10px] text-slate-400">
                  <div className="flex items-center gap-1">
                    <Radio className="w-3 h-3 text-emerald-400" /> Agent online
                  </div>
                  <div>
                    Tracking:{' '}
                    {tracking === null ? (
                      <button type="button" onClick={refreshTracking} className="text-emerald-300 underline">
                        check
                      </button>
                    ) : tracking ? (
                      <span className="text-emerald-300">ON</span>
                    ) : (
                      <span className="text-slate-500">OFF</span>
                    )}
                  </div>
                </div>
                {slewing && (
                  <span className="flex items-center gap-1 text-[10px] font-mono uppercase tracking-wide text-emerald-300">
                    <Loader2 className="w-3 h-3 animate-spin" /> Slewing…
                  </span>
                )}
              </div>

              <div className="flex items-end gap-2">
                <label className="flex-1 space-y-1">
                  <span className="block text-[9px] font-mono uppercase tracking-widest text-slate-500">RA (hours)</span>
                  <input
                    type="number"
                    step="0.01"
                    value={raInput}
                    onChange={(e) => setRaInput(e.target.value)}
                    className="w-full bg-slate-900/90 text-slate-200 text-[10px] font-mono border border-slate-700/80 rounded px-2 py-1"
                  />
                </label>
                <label className="flex-1 space-y-1">
                  <span className="block text-[9px] font-mono uppercase tracking-widest text-slate-500">Dec (deg)</span>
                  <input
                    type="number"
                    step="0.01"
                    value={decInput}
                    onChange={(e) => setDecInput(e.target.value)}
                    className="w-full bg-slate-900/90 text-slate-200 text-[10px] font-mono border border-slate-700/80 rounded px-2 py-1"
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={slewing || Number.isNaN(Number(raInput)) || Number.isNaN(Number(decInput))}
                  onClick={() => slewTo(Number(raInput), Number(decInput))}
                  className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wide rounded border border-slate-700 text-slate-300 hover:border-emerald-400 hover:text-emerald-300 disabled:opacity-50"
                >
                  Slew
                </button>
                <button
                  type="button"
                  onClick={abort}
                  className="flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-mono uppercase tracking-wide rounded border border-slate-700 text-slate-400 hover:border-rose-400 hover:text-rose-300"
                >
                  <Square className="w-3 h-3" />
                  Abort
                </button>
              </div>
            </div>
          )}

          {errorMessage && <p className="font-mono text-[10px] text-rose-400">{errorMessage}</p>}
        </div>
      )}
    </div>
  );
}
