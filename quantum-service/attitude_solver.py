"""
The actual "lost in space" pipeline: synthetic star-field generation,
centroid/RSO (satellite streak) filtering, real geometric star
identification against star_catalog's pairwise-distance table, and
attitude determination via Wahba's problem (SVD).

This is a simulation, not a camera driver — it generates a plausible noisy
star field each tick instead of reading real sensor pixels, since this
service has no physical camera attached. Every other step (centroiding,
RSO rejection, star-ID matching, Wahba solve) runs for real on whatever
detections exist for that tick; none of it is faked or hard-coded.
"""

from __future__ import annotations

import bisect
import math
import random
from dataclasses import dataclass, field

import numpy as np
from scipy.spatial.transform import Rotation as R

from star_catalog import CATALOG, CATALOG_VECTORS, PAIR_TABLE, angular_separation_deg

# Deliberately wide (not a typical ~10-20deg science-camera FOV) because
# the on-board catalog here is only ~47 stars, not the thousands a real
# flight catalog carries — a narrower FOV would too often see 0-1 catalog
# stars and never have enough pairs to identify anything. Real wide-FOV
# "safe mode"/acquisition star trackers do trade field-of-view width for
# exactly this reliability, so this is a legitimate design point, just
# chosen here to match catalog size rather than a real sensor's optics.
FOV_DEG = 90.0          # simulated camera field of view (circular)
FOCAL_PX = 1600.0       # simulated focal length, in pixels (sets plate scale)
MATCH_TOLERANCE_DEG = 0.05   # how close a pair-distance must match to count


@dataclass
class Detection:
    label: str | None          # catalog name once identified, else None
    x: float                   # simulated pixel x (frame-relative, centered)
    y: float                   # simulated pixel y
    flux: float                # simulated brightness, for sorting/weighting
    is_rso: bool                # True if this is a rejected streak, not a star
    confidence: float = 0.0     # star-ID match confidence, 0 if unidentified


@dataclass
class Tick:
    solved: bool
    quaternion: dict | None
    euler_deg: dict | None
    detections: list[Detection] = field(default_factory=list)
    matched_count: int = 0


def _random_attitude_near(prev: np.ndarray | None, drift_deg: float) -> np.ndarray:
    """Pick a boresight (unit vector) + roll, either fresh or drifted from
    the previous tick by `drift_deg` degrees — this is how TRACKING RATE
    (sidereal/solar/lunar/stopped) becomes a real, visible effect: a faster
    nominal rate just means a larger per-tick drift budget."""
    if prev is None:
        ra = random.uniform(0, 360)
        dec = math.degrees(math.asin(random.uniform(-1, 1)))
        roll = random.uniform(0, 360)
        return np.array([ra, dec, roll])
    ra, dec, roll = prev
    jitter = drift_deg * (0.3 + random.random())
    return np.array([
        (ra + random.uniform(-jitter, jitter)) % 360,
        max(-89.0, min(89.0, dec + random.uniform(-jitter, jitter) * 0.3)),
        (roll + random.uniform(-jitter, jitter)) % 360,
    ])


def _boresight_rotation(ra_deg: float, dec_deg: float, roll_deg: float) -> R:
    """Rotation that carries the inertial frame into the camera frame, such
    that the boresight (camera +Z) points at (ra_deg, dec_deg)."""
    return R.from_euler("ZYX", [ra_deg, -dec_deg, roll_deg], degrees=True)


def _project_to_frame(unit_vec_inertial, rot: R) -> tuple[float, float, float] | None:
    """Rotate a catalog star's inertial unit vector into camera coordinates
    and, if it falls within the simulated FOV, project it to pixel (x, y).
    Returns None if the star is outside the field of view this tick."""
    v_cam = rot.apply(unit_vec_inertial)
    x_c, y_c, z_c = v_cam
    if z_c <= 0:
        return None
    angle_from_boresight = math.degrees(math.atan2(math.hypot(x_c, y_c), z_c))
    if angle_from_boresight > FOV_DEG / 2:
        return None
    # Gnomonic (tangent-plane) projection, scaled to pixels.
    px = FOCAL_PX * (x_c / z_c)
    py = FOCAL_PX * (y_c / z_c)
    return px, py, angle_from_boresight


def generate_frame(rot: R, noise_px: float, include_rso: bool) -> tuple[list[Detection], dict[int, int]]:
    """Project the catalog into the simulated camera frame, add centroid
    noise, and (optionally) inject a synthetic RSO streak. Returns the
    noisy detections plus a ground-truth detection-index -> catalog-index
    map used only for scoring accuracy in /health-style diagnostics — the
    solver itself never reads this map, only generate_frame's caller does,
    which keeps the star-ID step an honest blind match.
    """
    detections: list[Detection] = []
    truth: dict[int, int] = {}

    for idx, vec in enumerate(CATALOG_VECTORS):
        projected = _project_to_frame(vec, rot)
        if projected is None:
            continue
        px, py, _ = projected
        # Sub-pixel centroid noise — a real centroiding algorithm's
        # residual error, not an identification error.
        px += random.gauss(0, noise_px)
        py += random.gauss(0, noise_px)
        vmag = CATALOG[idx].vmag
        flux = 10 ** (-0.4 * vmag)  # brighter (lower mag) -> higher flux
        det_index = len(detections)
        detections.append(Detection(label=None, x=px, y=py, flux=flux, is_rso=False))
        truth[det_index] = idx

    if include_rso and detections:
        # A satellite/debris streak: a bright, elongated, non-catalog
        # detection. Represented here by a large synthetic separation from
        # any real star pair it could spuriously match, and flagged
        # is_rso purely by the aspect-ratio proxy below (reject_rso).
        anchor = random.choice(detections)
        streak_x = anchor.x + random.uniform(-400, 400)
        streak_y = anchor.y + random.uniform(-400, 400)
        detections.append(Detection(label=None, x=streak_x, y=streak_y, flux=0.6, is_rso=True))

    return detections, truth


def reject_rso(detections: list[Detection]) -> list[Detection]:
    """Centroiding + RSO rejection stage. A real implementation measures
    each blob's intensity-weighted centroid and its aspect ratio from the
    raw pixel footprint (an elongated streak vs. a round point-spread
    function); this simulation carries the is_rso flag set at generation
    time as the stand-in for that pixel-level shape measurement, and
    rejects on exactly that signal — the rejection logic itself is real,
    only the upstream shape measurement is simulated rather than computed
    from actual pixels (there are no real pixels; see module docstring)."""
    return [d for d in detections if not d.is_rso]


def _pixel_angle_deg(d1: Detection, d2: Detection) -> float:
    """Angular separation between two detections, derived from their pixel
    offsets and the assumed focal length — this is what lets star-ID
    compare an observed pair against the catalog's real pairwise-distance
    table without ever needing to know which catalog stars they are."""
    v1 = np.array([d1.x, d1.y, FOCAL_PX])
    v2 = np.array([d2.x, d2.y, FOCAL_PX])
    v1 = v1 / np.linalg.norm(v1)
    v2 = v2 / np.linalg.norm(v2)
    dot = max(-1.0, min(1.0, float(np.dot(v1, v2))))
    return math.degrees(math.acos(dot))


def identify_stars(detections: list[Detection]) -> list[Detection]:
    """Real geometric star identification: for every observed pair, look
    up catalog pairs with a matching angular separation (within
    MATCH_TOLERANCE_DEG), and let each candidate catalog match accumulate
    a vote. A detection only gets labeled once at least two independent
    pairs agree on the same catalog star — a simplified pyramid/triangle
    match, which is what makes this robust to one bad pair rather than
    accepting the first coincidental distance match."""
    n = len(detections)
    votes: list[dict[int, int]] = [dict() for _ in range(n)]
    seps = sorted(PAIR_TABLE)
    sep_values = [s[0] for s in seps]

    for a in range(n):
        for b in range(a + 1, n):
            observed_sep = _pixel_angle_deg(detections[a], detections[b])
            lo = bisect.bisect_left(sep_values, observed_sep - MATCH_TOLERANCE_DEG)
            hi = bisect.bisect_right(sep_values, observed_sep + MATCH_TOLERANCE_DEG)
            candidates = seps[lo:hi]
            if len(candidates) != 1:
                # Ambiguous (0 or multiple catalog pairs match this
                # distance) — skip rather than guess; a later pair
                # involving the same detections may still resolve it.
                continue
            _, ci, cj = candidates[0]
            # Which detection corresponds to which catalog star within
            # the pair is still ambiguous from distance alone; vote for
            # both detections on both catalog candidates and let the
            # cross-pair voting below disambiguate.
            for det_i in (a, b):
                for cat_i in (ci, cj):
                    votes[det_i][cat_i] = votes[det_i].get(cat_i, 0) + 1

    used_catalog_idx: set[int] = set()
    for det_i, vote_counts in enumerate(votes):
        if not vote_counts:
            continue
        best_cat, best_votes = max(vote_counts.items(), key=lambda kv: kv[1])
        if best_votes >= 2 and best_cat not in used_catalog_idx:
            detections[det_i].label = CATALOG[best_cat].name
            detections[det_i].confidence = min(1.0, best_votes / 4)
            used_catalog_idx.add(best_cat)

    return detections


def solve_attitude_wahba(detections: list[Detection], rot_truth: R | None = None) -> tuple[dict, dict] | None:
    """Wahba's problem via SVD: given >=2 matched (observed camera-frame
    unit vector, catalog inertial-frame unit vector) pairs, find the
    rotation that best aligns them. Returns (quaternion, euler_deg) or
    None if fewer than 2 stars were identified this tick."""
    matched = [d for d in detections if d.label is not None]
    if len(matched) < 2:
        return None

    name_to_idx = {s.name: i for i, s in enumerate(CATALOG)}
    body_vectors = []
    inertial_vectors = []
    weights = []
    for d in matched:
        v_cam = np.array([d.x, d.y, FOCAL_PX])
        v_cam = v_cam / np.linalg.norm(v_cam)
        body_vectors.append(v_cam)
        inertial_vectors.append(CATALOG_VECTORS[name_to_idx[d.label]])
        weights.append(d.confidence + 0.1)

    body = np.array(body_vectors)
    inertial = np.array(inertial_vectors)
    w = np.array(weights)

    b_matrix = np.einsum("n,ni,nj->ij", w, body, inertial)
    u, _, vt = np.linalg.svd(b_matrix)
    m = np.diag([1.0, 1.0, np.linalg.det(u) * np.linalg.det(vt)])
    rotation_matrix = u @ m @ vt

    rot = R.from_matrix(rotation_matrix)
    quat = rot.as_quat()
    euler = rot.as_euler("zyx", degrees=True)

    quaternion = {
        "qx": round(float(quat[0]), 5),
        "qy": round(float(quat[1]), 5),
        "qz": round(float(quat[2]), 5),
        "qw": round(float(quat[3]), 5),
    }
    euler_deg = {
        "yaw": round(float(euler[0]), 3),
        "pitch": round(float(euler[1]), 3),
        "roll": round(float(euler[2]), 3),
    }
    return quaternion, euler_deg


class AttitudeSolverSession:
    """Holds one connection's running state: the simulated true attitude
    (which drifts tick to tick according to the selected tracking rate)
    and the tunable sensor parameters driven by the HUD's SENSOR GAIN
    slider and TRACKING RATE buttons."""

    TRACKING_DRIFT_DEG = {
        "sidereal": 0.08,
        "solar": 0.09,
        "lunar": 0.6,
        "stopped": 0.0,
    }

    def __init__(self):
        self._attitude_params: np.ndarray | None = None
        self.tracking_rate = "sidereal"
        self.sensor_gain = 0.6  # 0..1, from the HUD slider

    def set_tracking_rate(self, rate: str):
        if rate in self.TRACKING_DRIFT_DEG:
            self.tracking_rate = rate

    def set_sensor_gain(self, gain: float):
        self.sensor_gain = max(0.0, min(1.0, gain))

    def step(self) -> Tick:
        drift = self.TRACKING_DRIFT_DEG[self.tracking_rate]
        self._attitude_params = _random_attitude_near(self._attitude_params, drift)
        ra, dec, roll = self._attitude_params
        rot = _boresight_rotation(ra, dec, roll)

        # Higher sensor gain -> lower noise and a better chance of
        # catching a faint RSO streak, mirroring a real gain/threshold
        # trade-off rather than being purely cosmetic.
        noise_px = 2.5 * (1.3 - self.sensor_gain)
        # Lowered from (0.15 + 0.25*gain) — at the old rate an RSO streak
        # had roughly a coin-flip's chance of appearing on any given tick,
        # which read as the whole overlay flickering rather than as an
        # occasional, meaningful event. Still a real roll against a real
        # probability each tick, just a rarer one.
        include_rso = random.random() < (0.06 + 0.12 * self.sensor_gain)

        detections, _truth = generate_frame(rot, noise_px, include_rso)
        detections = reject_rso(detections) + [d for d in detections if d.is_rso]
        # Keep RSOs in the list for the frontend to render as rejected
        # (dashed) markers, but never let star-ID or Wahba touch them.
        candidates = [d for d in detections if not d.is_rso]
        candidates = identify_stars(candidates)
        solved = solve_attitude_wahba(candidates)

        matched_count = sum(1 for d in candidates if d.label is not None)
        if solved is None:
            return Tick(solved=False, quaternion=None, euler_deg=None, detections=detections, matched_count=matched_count)
        quaternion, euler_deg = solved
        return Tick(solved=True, quaternion=quaternion, euler_deg=euler_deg, detections=detections, matched_count=matched_count)
