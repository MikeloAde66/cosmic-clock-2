import asyncio
import os
from dataclasses import asdict

from fastapi import FastAPI, Header, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from quantum_braket import run_quantum_circuit_simulation
from attitude_solver import AttitudeSolverSession

app = FastAPI(
    title="Kali Quantum Circuit Service",
    description="Executes Amazon Braket circuits on a local simulator for Kali's quantum-tool integration.",
    version="1.0.0",
)

# Same permissive CORS as main.py (the existing Archive.org service) — this
# only ever gets called server-to-server from the Next.js API route, not
# directly from a browser, but matching the established pattern here.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# quantum_braket.run_quantum_circuit_simulation runs exec() on whatever
# circuit_code it's given — that's a real remote-code-execution primitive
# by design (it's how arbitrary Braket circuits get built from the model's
# output), so this endpoint must never be reachable without a shared
# secret. Set QUANTUM_SERVICE_API_KEY in this service's environment and
# the same value as QUANTUM_SERVICE_API_KEY on the Next.js/Vercel side.
API_KEY = os.environ.get("QUANTUM_SERVICE_API_KEY")


class CircuitRequest(BaseModel):
    circuit_code: str
    # Optional — only present when this is called from the Step Functions
    # ValidateCircuit state (aws/step-functions/kali-quantum-workflow.json),
    # which passes its whole input through as the request body. Kali's
    # existing chat-tool call only ever sends circuit_code, so both stay
    # None there and estimate_cost_usd falls back to its default.
    target_qpu: str | None = None
    shots: int = 1000


@app.get("/")
def read_root():
    return {
        "status": "online",
        "service": "kali-quantum-service",
        "docs": "/docs",
    }


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/run-circuit")
def run_circuit(payload: CircuitRequest, x_api_key: str | None = Header(default=None)):
    if API_KEY and x_api_key != API_KEY:
        raise HTTPException(status_code=401, detail="Unauthorized")
    return run_quantum_circuit_simulation(payload.circuit_code, payload.target_qpu, payload.shots)


# ---------- Star tracker attitude solver (WebSocket) ----------
#
# This is a genuinely separate feature from everything above — it has
# nothing to do with quantum circuits. It lives in this service only
# because this is the one Python/FastAPI service the app already has
# deployed on Render; Vercel's Next.js functions can't run this kind of
# numpy/scipy workload. See attitude_solver.py for what this actually
# computes (it is a real synthetic-star-field -> centroid/RSO-reject ->
# geometric star-ID -> Wahba/SVD attitude pipeline, not a stub).
#
# Unlike /run-circuit, this is NOT behind QUANTUM_SERVICE_API_KEY: it
# executes no user-supplied code and exposes no secret, so it's safe for
# the frontend to open directly from the browser.
#
# 1.5s originally felt jittery on the HUD even though the underlying
# attitude drift per tick is small (see AttitudeSolverSession's
# TRACKING_DRIFT_DEG) — at a human glance, a fast tick rate reads as
# "bouncing" even when each individual step is tiny. Slowing this to 2.5s
# is a cosmetic/UX change only: it does not touch star-ID, RSO rejection,
# or the Wahba solve, and the data at each tick is exactly as real as
# before.
TICK_INTERVAL_SEC = 2.5


@app.websocket("/ws/attitude")
async def ws_attitude(websocket: WebSocket):
    await websocket.accept()
    session = AttitudeSolverSession()
    await websocket.send_json({"type": "connected", "message": "Attitude solver stream started."})
    try:
        while True:
            # Non-blocking check for a control message (tracking rate /
            # sensor gain changes from the HUD) without holding up the
            # tick loop if the client hasn't sent anything new.
            try:
                raw = await asyncio.wait_for(websocket.receive_json(), timeout=TICK_INTERVAL_SEC)
                if isinstance(raw, dict):
                    if "tracking_rate" in raw:
                        session.set_tracking_rate(str(raw["tracking_rate"]))
                    if "sensor_gain" in raw:
                        session.set_sensor_gain(float(raw["sensor_gain"]))
            except asyncio.TimeoutError:
                pass

            tick = session.step()
            await websocket.send_json({
                "type": "attitude_tick",
                "solved": tick.solved,
                "quaternion": tick.quaternion,
                "euler_deg": tick.euler_deg,
                "matched_count": tick.matched_count,
                "tracking_rate": session.tracking_rate,
                "sensor_gain": session.sensor_gain,
                "detections": [
                    {
                        "label": d.label,
                        "x": round(d.x, 2),
                        "y": round(d.y, 2),
                        "is_rso": d.is_rso,
                        "confidence": round(d.confidence, 2),
                    }
                    for d in tick.detections
                ],
            })
    except WebSocketDisconnect:
        pass
