from __future__ import annotations

from pathlib import Path

import anywidget
import numpy as np
import traitlets

from . import core

HERE = Path(__file__).parent


class Allotax(anywidget.AnyWidget):
    """Allotaxonograph of one ``Comparison``, set with ``show``.

    Drag the α dial; select by dragging a region, clicking or brushing cells, clicking a contour,
    or clicking types in the list. Double-click or Escape clears.

    Outputs: ``alpha_index`` into ``ALPHAS`` and ``query``, the selection as a predicate in the
    histogram's own units: {} | {"box": {"shift": [lo, hi], "depth": [lo, hi]}} |
    {"cells": [[i, j], ...]} | {"types": [...]} | {"delta": level}. ``picked`` evaluates it.
    """

    _esm = HERE / "allotax.js"
    _css = HERE / "allotax.css"
    data = traitlets.Dict({}).tag(sync=True)
    alphas = traitlets.List([[core.label(a), None if np.isinf(a) else a] for a in core.ALPHAS]).tag(sync=True)
    alpha_index = traitlets.Int(core.ALPHAS.index(1 / 3)).tag(sync=True)
    mode = traitlets.Enum(["region", "cells", "contour"], "region").tag(sync=True)
    query = traitlets.Dict({}).tag(sync=True)
    top = traitlets.Int(30).tag(sync=True)           # types listed

    def show(self, c: core.Comparison, titles, bins: int = 15):
        self.data = {"types": c.types.tolist(), "ranks": c.ranks.tolist(), "counts": c.counts.tolist(),
                     "cells": core.cells(c, bins).tolist(), "bins": bins, "titles": [str(t) for t in titles]}

    @property
    def alpha(self) -> float:
        return core.ALPHAS[self.alpha_index]

    def picked(self, c: core.Comparison) -> np.ndarray:
        """Boolean mask of the types the current query selects in ``c``."""
        return core.select(c, self.query, self.alpha, self.data["bins"])
