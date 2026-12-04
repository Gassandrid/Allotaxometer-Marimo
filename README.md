# allotax-widget

An interactive allotaxonograph for marimo and Jupyter. It compares two ranked systems
(word counts in two corpora, names in two years, species in two samples) with
rank-turbulence divergence (Dodds et al. 2023) and hands your selection back to Python.

```bash
uv sync
uv run marimo edit notebooks/demo.py
uv run pytest
```

## Use

```python
import marimo as mo
import allotax_widget as ax

c = ax.compare({"the": 120, "of": 80, "cat": 3}, {"the": 110, "dog": 40, "of": 30})
widget = mo.ui.anywidget(ax.Allotax())
widget.show(c, ["corpus A", "corpus B"])
widget
```

In another cell, `widget.alpha` is the dial's α and `widget.picked(c)` is a boolean mask
over `c.types` for the current selection. `ax.rtd(c, alpha)` gives every type's
contribution to the divergence; the contributions sum to D. In Jupyter, display
`ax.Allotax()` directly and read the same attributes.

The selection is a predicate in the histogram's own units, so it carries over to other
data: `{"box": {"shift": [lo, hi], "depth": [lo, hi]}}` from a dragged region,
`{"cells": [[i, j], ...]}` from brushed cells, `{"delta": level}` from a clicked contour, or
`{"types": [...]}` from names clicked in the list.

Restyle by setting the `--ax-*` CSS variables on `.allotax` (see
`src/allotax_widget/allotax.css`).

## Relation to the original

The allotaxonometer is the Vermont Complex Systems Institute's
([allotaxonometer-ui](https://github.com/Vermont-Complex-Systems/allotaxonometer-ui),
[allotaxonometer-core](https://github.com/Vermont-Complex-Systems/allotaxonometer-core)).
This package reimplements the divergence in numpy and the figure as an AnyWidget so that
selections feed analysis cells. It has not yet been checked against their code; see
`TECHNICAL_DEBT.md`. The demo downloads their MIT-licensed baby-name fixtures at a pinned
commit and checks SHA-256.

Dodds, P. S., Minot, J. R., Arnold, M. V., et al. (2023). Allotaxonometry and
rank-turbulence divergence: a universal instrument for comparing complex systems.
*EPJ Data Science* 12, 37.
