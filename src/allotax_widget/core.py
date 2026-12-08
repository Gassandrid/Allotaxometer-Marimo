"""Rank-turbulence divergence between two ranked systems (Dodds et al. 2023, EPJ Data Science 12:37).

``read`` turns a file into a {type: count} system, ``compare`` merges two systems into one
``Comparison``, ``rtd`` gives every type's contribution to D^R_alpha, and ``select`` evaluates
an ``Allotax`` widget query.
Ranks, limits and normalization follow the paper's Eqs. 7-12.
"""

from __future__ import annotations

import csv
import io
import json
import re
from collections import Counter
from collections.abc import Mapping
from dataclasses import dataclass
from fractions import Fraction
from pathlib import Path

import numpy as np
from scipy.stats import rankdata

ALPHAS = (0, 1 / 12, 1 / 6, 1 / 4, 1 / 3, 5 / 12, 1 / 2, 2 / 3, 1, 2, 5, np.inf)   # the paper's Flipbook S1


def label(alpha: float) -> str:
    return "∞" if np.isinf(alpha) else str(Fraction(alpha).limit_denominator(12))


@dataclass(frozen=True)
class Comparison:
    """Two systems over the union of their types. counts and ranks are (2, n); a type absent
    from a system has count 0 there and ties for its last rank."""

    types: np.ndarray
    counts: np.ndarray
    ranks: np.ndarray

    @classmethod
    def of(cls, types, counts) -> Comparison:
        counts = np.asarray(counts, dtype=float)
        return cls(np.asarray(types), counts, rankdata(-counts, method="average", axis=1))

    @property
    def present(self) -> np.ndarray:
        return self.counts > 0

    def keep(self, mask) -> Comparison:
        """The same two systems restricted to some types, ranked again."""
        return Comparison.of(self.types[mask], self.counts[:, mask])


# File suffix -> {type: count} from the file's bytes.
READERS = {
    ".json": lambda raw: {row["types"]: row["counts"] for row in json.loads(raw)},     # the allotaxonometer's own format
    ".csv": lambda raw: {row[0]: float(row[1]) for row in list(csv.reader(io.StringIO(raw.decode())))[1:]},   # header row first
    ".txt": lambda raw: Counter(re.findall(r"[^\W\d_]+(?:['’][^\W\d_]+)*", raw.decode().lower())),        # text, counted by word
}


def read(name: str, raw: bytes) -> dict[str, float]:
    """One system from a file's name and bytes: the format is its suffix, a key of ``READERS``."""
    return READERS[Path(name).suffix.lower()](raw)


def compare(a: Mapping[str, float], b: Mapping[str, float]) -> Comparison:
    types = list(dict.fromkeys([*a, *b]))
    return Comparison.of(types, [[s.get(t, 0) for t in types] for s in (a, b)])


def elements(ranks: np.ndarray, alpha: float) -> np.ndarray:
    """Unnormalized per-type terms of Eq. 7, with Eqs. 9 and 11 at alpha = 0 and infinity."""
    x, y = 1 / np.asarray(ranks, dtype=float)
    if alpha == 0:
        return np.abs(np.log(x / y))
    if np.isinf(alpha):
        return np.where(x == y, 0.0, np.maximum(x, y))
    return (alpha + 1) / alpha * np.abs(x**alpha - y**alpha) ** (1 / (alpha + 1))


def normalization(c: Comparison, alpha: float) -> float:
    """Eq. 8: the same sum with system 1's N1 types set against rank N1 + N2/2 and system 2's
    against N2 + N1/2, the paper's stand-in for two systems that share no types."""
    n = c.present.sum(axis=1)
    return sum(elements([c.ranks[s, c.present[s]], np.full(n[s], n[s] + n[1 - s] / 2)], alpha).sum()
               for s in (0, 1))


def rtd(c: Comparison, alpha: float) -> np.ndarray:
    """Every type's contribution to D^R_alpha. The contributions sum to the divergence."""
    return elements(c.ranks, alpha) / normalization(c, alpha)


def coordinates(c: Comparison) -> tuple[np.ndarray, np.ndarray]:
    """The rotated histogram's axes: shift = log10(r1 / r2), positive toward system 2, and
    depth = log10 of the geometric-mean rank."""
    u, v = np.log10(c.ranks)
    return u - v, (u + v) / 2


def cells(c: Comparison, bins: int = 15) -> np.ndarray:
    """(2, n) histogram cell of every type: log10 rank in each system, ``bins`` cells per decade."""
    return np.floor(np.log10(c.ranks) * bins).astype(int)


def _box(c, box, alpha, bins):
    shift, depth = coordinates(c)
    (s0, s1), (d0, d1) = box["shift"], box["depth"]
    return (shift >= s0) & (shift <= s1) & (depth >= d0) & (depth <= d1)


def _cells(c, chosen, alpha, bins):
    i, j = cells(c, bins)
    return np.isin(i * 100_000 + j, [a * 100_000 + b for a, b in chosen])


# Query kind -> mask of types. A query holds one kind.
QUERIES = {
    "box": _box,
    "cells": _cells,
    "types": lambda c, types, alpha, bins: np.isin(c.types, types),
    "delta": lambda c, level, alpha, bins: rtd(c, alpha) >= level,
}


def select(c: Comparison, query: dict, alpha: float = 1 / 3, bins: int = 15) -> np.ndarray:
    """Boolean mask of the types a ``Allotax`` query picks. The empty query picks none."""
    mask = np.zeros(len(c.types), dtype=bool)
    for kind, value in query.items():
        mask = QUERIES[kind](c, value, alpha, bins)
    return mask
