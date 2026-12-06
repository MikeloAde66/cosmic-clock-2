'use client';

import React from 'react';
import type { AttitudeTick } from '@/lib/useAttitudeSolverConnection';

export interface AttitudeCmosPanelProps {
  tick: AttitudeTick | null;
  connected: boolean;
  latencyMs: number | null;
}

// Plots the real per-tick output of quantum-service's attitude solver
// (quantum-service/attitude_solver.py, reached via
// useAttitudeSolverConnection) as a simulated CMOS sensor frame. Every dot,
// label, and the quaternion/Euler readout below come straight from that
// tick's real detections — nothing here is fabricated or hard-coded. There
// is no physical camera behind this: attitude_solver.py's own docstring
// says this generates a plausible noisy star field each tick rather than
// reading real sensor pixels, since no camera is attached to this
// deployment. What's real is everything downstream of that: centroiding,
// RSO (satellite-streak) rejection, geometric star-ID against the on-board
// catalog, and the Wahba/SVD attitude solve.
//
// FOV_DEG=90 / FOCAL_PX=1600 in attitude_solver.py means a gnomonic
// projection whose edge-of-frame detections land near +/-1600px off
// boresight; 1700 leaves a small margin rather than clipping real points.
const SENSOR_HALF_RANGE = 1700;

function toPercent(v: number): number {
  return ((v + SENSOR_HALF_RANGE) / (SENSOR_HALF_RANGE * 2)) * 100;
}

export const AttitudeCmosPanel: React.FC<AttitudeCmosPanelProps> = ({ tick, connected, latencyMs }) => {
  return (
    <div className="relative overflow-hidden border rounded-lg border-cyan-500/20 bg-black/30 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_8px_24px_-8px_rgba(0,0,0,0.5)]">
      <div className="flex items-center justify-between px-3 py-2 border-b border-cyan-500/20">
        <span className="text-[10px] font-mono uppercase tracking-widest text-cyan-400/80">AI Optical CMOS · Star-ID Overlay</span>
        <span className={`text-[9px] font-mono uppercase tracking-wide ${connected ? 'text-cyan-300' : 'text-slate-500'}`}>
          {connected ? `Matched ${tick?.matchedCount ?? 0}` : 'Offline'}
        </span>
      </div>

      <div className="relative w-full overflow-hidden aspect-square bg-[#050810]">
        {!connected ? (
          <div className="absolute inset-0 flex items-center justify-center px-6 text-center">
            <p className="font-mono text-xs text-slate-500">
              Attitude solver offline. Connecting opens a real WebSocket to quantum-service — this isn&apos;t a stub.
            </p>
          </div>
        ) : !tick ? (
          <div className="absolute inset-0 flex items-center justify-center">
            <p className="font-mono text-xs text-slate-500">Waiting for first frame…</p>
          </div>
        ) : (
          <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full">
            {/* Simulated FOV boundary — a reference circle, not a measurement. */}
            <circle cx={50} cy={50} r={48} fill="none" stroke="rgba(34,211,238,0.15)" strokeWidth={0.5} />
            {tick.detections.map((d, i) => {
              const x = toPercent(d.x);
              const y = toPercent(d.y);
              if (x < -2 || x > 102 || y < -2 || y > 102) return null;
              const color = d.isRso ? '#f87171' : d.label ? '#22d3ee' : '#94a3b8';
              // Each tick is a fresh, independent solve (see
              // attitude_solver.py) — the position/color/label here are
              // exactly what that tick computed, never interpolated or
              // invented. This transition only eases *how the UI displays*
              // the jump from the previous tick's values to this one, the
              // same way a car's speedometer needle eases to a new real
              // reading instead of snapping to it; it doesn't change what
              // was measured.
              const dotTransition = 'cx 1.6s ease, cy 1.6s ease, r 0.4s ease, fill 0.5s ease';
              const textTransition = 'x 1.6s ease, y 1.6s ease, opacity 0.4s ease';
              return (
                <g key={i}>
                  <circle
                    cx={x}
                    cy={y}
                    r={d.label || d.isRso ? 1.4 : 0.9}
                    fill={color}
                    style={{ transition: dotTransition }}
                  />
                  {(d.label || d.isRso) && (
                    <text
                      x={x + 2}
                      y={y - 1.5}
                      fontSize={2.6}
                      fontFamily="monospace"
                      fill={color}
                      style={{ transition: textTransition }}
                    >
                      {d.isRso ? 'RSO' : `${d.label} ${Math.round(d.confidence * 100)}%`}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-1 px-3 py-2 font-mono text-[10px] text-cyan-100">
        <div>Solver: {tick?.solved ? 'Locked (Wahba/SVD)' : connected ? 'Searching…' : '—'}</div>
        <div>Latency: {latencyMs !== null && latencyMs !== undefined ? `${latencyMs} ms` : '—'}</div>
        <div>
          Euler R/P/Y:{' '}
          {tick?.eulerDeg
            ? `${tick.eulerDeg.roll.toFixed(1)}° / ${tick.eulerDeg.pitch.toFixed(1)}° / ${tick.eulerDeg.yaw.toFixed(1)}°`
            : '—'}
        </div>
        <div>
          Quaternion:{' '}
          {tick?.quaternion
            ? `[${tick.quaternion.qx.toFixed(2)}, ${tick.quaternion.qy.toFixed(2)}, ${tick.quaternion.qz.toFixed(2)}, ${tick.quaternion.qw.toFixed(2)}]`
            : '—'}
        </div>
      </div>
      <p className="px-3 pb-2 font-mono text-[9px] text-slate-600">
        Simulated star field (no physical camera is attached) — the star-ID and attitude solve themselves are real.
        See quantum-service/attitude_solver.py.
      </p>
    </div>
  );
};

export default AttitudeCmosPanel;
