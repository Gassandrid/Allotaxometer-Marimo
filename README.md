# allotax-widget

The [allotaxonometer](https://github.com/Vermont-Complex-Systems/allotaxonometer-ui) of the
Vermont Complex Systems Institute as an AnyWidget for marimo and Jupyter. It compares two
ranked lists with rank-turbulence divergence
([Dodds et al. 2023](https://doi.org/10.1140/epjds/s13688-023-00400-x)) and hands your
selection back to Python.

```bash
uv sync
uv run marimo edit demo.py
```

```python
import marimo as mo
import allotax_widget as ax

c = ax.compare({"the": 120, "of": 80, "cat": 3}, {"the": 110, "dog": 40, "of": 30})
widget = mo.ui.anywidget(ax.Allotax())
widget.show(c, ["corpus A", "corpus B"])
widget
```

`widget.alpha` is the dial's α, `widget.picked(c)` is a mask over `c.types` for the current
selection, and `ax.rtd(c, widget.alpha)` gives every type's share of the divergence.
