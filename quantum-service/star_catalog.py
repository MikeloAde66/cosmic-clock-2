"""
A small on-board star catalog for the attitude solver.

Real flight star trackers don't match against the full Hipparcos/Tycho
catalog (millions of entries) — they use a reduced catalog of a few hundred
to a few thousand of the brightest, most uniquely-identifiable stars, which
is exactly what this is: ~47 real, extremely well-documented named bright
stars (the kind used throughout celestial navigation and amateur astronomy),
spread across the whole sky so there's always a usable cluster inside any
reasonable field of view.

Precision note (read this before trusting these numbers for anything else):
coordinates below are J2000, rounded to roughly 0.01h RA / 0.01deg Dec —
accurate enough to identify a star and simulate realistic pattern-matching
geometry, but NOT navigation-grade or observatory-grade precision (real
almanac data carries proper motion, precession, and arcsecond-level
accuracy this does not attempt). Good enough to simulate "which stars are
in this patch of sky and how far apart are they" — not good enough to
point a real telescope from these numbers alone.
"""

from dataclasses import dataclass
import math


@dataclass(frozen=True)
class CatalogStar:
    name: str
    ra_hours: float   # J2000 right ascension, hours
    dec_deg: float    # J2000 declination, degrees
    vmag: float       # apparent visual magnitude (lower = brighter)


# name, RA (hours), Dec (degrees), Vmag
CATALOG: list[CatalogStar] = [
    CatalogStar("Sirius", 6.75, -16.72, -1.46),
    CatalogStar("Canopus", 6.40, -52.70, -0.74),
    CatalogStar("Arcturus", 14.26, 19.18, -0.05),
    CatalogStar("Vega", 18.62, 38.78, 0.03),
    CatalogStar("Capella", 5.28, 45.998, 0.08),
    CatalogStar("Rigel", 5.24, -8.20, 0.13),
    CatalogStar("Procyon", 7.65, 5.22, 0.34),
    CatalogStar("Achernar", 1.63, -57.24, 0.45),
    CatalogStar("Betelgeuse", 5.92, 7.41, 0.50),
    CatalogStar("Hadar", 14.06, -60.37, 0.61),
    CatalogStar("Altair", 19.85, 8.87, 0.76),
    CatalogStar("Acrux", 12.44, -63.10, 0.77),
    CatalogStar("Aldebaran", 4.60, 16.51, 0.85),
    CatalogStar("Antares", 16.49, -26.43, 0.96),
    CatalogStar("Spica", 13.42, -11.16, 0.98),
    CatalogStar("Pollux", 7.76, 28.03, 1.14),
    CatalogStar("Fomalhaut", 22.96, -29.62, 1.16),
    CatalogStar("Deneb", 20.69, 45.28, 1.25),
    CatalogStar("Mimosa", 12.79, -59.69, 1.25),
    CatalogStar("Regulus", 10.14, 11.97, 1.36),
    CatalogStar("Adhara", 6.98, -28.97, 1.50),
    CatalogStar("Castor", 7.58, 31.89, 1.58),
    CatalogStar("Gacrux", 12.52, -57.11, 1.63),
    CatalogStar("Bellatrix", 5.42, 6.35, 1.64),
    CatalogStar("Elnath", 5.44, 28.61, 1.65),
    CatalogStar("Miaplacidus", 9.22, -69.72, 1.68),
    CatalogStar("Alnilam", 5.60, -1.20, 1.69),
    CatalogStar("Alnitak", 5.68, -1.94, 1.74),
    CatalogStar("Alnair", 22.14, -46.96, 1.74),
    CatalogStar("Regor", 8.16, -47.34, 1.75),
    CatalogStar("Alioth", 12.90, 55.96, 1.76),
    CatalogStar("Mirfak", 3.41, 49.86, 1.79),
    CatalogStar("Dubhe", 11.06, 61.75, 1.79),
    CatalogStar("Wezen", 7.14, -26.39, 1.83),
    CatalogStar("Alkaid", 13.79, 49.31, 1.86),
    CatalogStar("Avior", 8.38, -59.51, 1.86),
    CatalogStar("Menkalinan", 5.99, 44.95, 1.90),
    CatalogStar("Atria", 16.81, -69.03, 1.91),
    CatalogStar("Alhena", 6.63, 16.40, 1.93),
    CatalogStar("Peacock", 20.43, -56.74, 1.94),
    CatalogStar("Polaris", 2.53, 89.26, 1.98),
    CatalogStar("Mirzam", 6.38, -17.96, 1.98),
    CatalogStar("Alphard", 9.46, -8.66, 1.99),
    CatalogStar("Hamal", 2.12, 23.46, 2.00),
    CatalogStar("Mizar", 13.40, 54.93, 2.04),
    CatalogStar("Nunki", 18.92, -26.30, 2.05),
    CatalogStar("Algieba", 10.33, 19.84, 2.08),
]


def _to_unit_vector(ra_hours: float, dec_deg: float) -> tuple[float, float, float]:
    ra_rad = ra_hours * (math.pi / 12.0)
    dec_rad = math.radians(dec_deg)
    x = math.cos(dec_rad) * math.cos(ra_rad)
    y = math.cos(dec_rad) * math.sin(ra_rad)
    z = math.sin(dec_rad)
    return (x, y, z)


# Precomputed once at import time: each star's inertial-frame unit vector,
# and the full pairwise angular-separation table used by the star-ID
# matcher (star_id.py) to recognize catalog patterns regardless of how the
# camera is rotated.
CATALOG_VECTORS: list[tuple[float, float, float]] = [
    _to_unit_vector(s.ra_hours, s.dec_deg) for s in CATALOG
]


def angular_separation_deg(i: int, j: int) -> float:
    ax, ay, az = CATALOG_VECTORS[i]
    bx, by, bz = CATALOG_VECTORS[j]
    dot = max(-1.0, min(1.0, ax * bx + ay * by + az * bz))
    return math.degrees(math.acos(dot))


# (separation_deg, i, j) for every catalog pair, sorted by separation so
# the matcher can binary-search it. Built once at import time — ~47 stars
# is ~1,081 pairs, trivial.
PAIR_TABLE: list[tuple[float, int, int]] = sorted(
    (angular_separation_deg(i, j), i, j)
    for i in range(len(CATALOG))
    for j in range(i + 1, len(CATALOG))
)
