# Technical debt

### Eq. 8 does not give 1 for disjoint systems does not give 1 for disjoint systems of unequal size

`core.normalization` follows Eq. 8 as `allotaxonometer-core` (`rtd.rs`) and
`allotaxonometer-ui` (`pipeline.js`) code it, read at b6c9d5b9 and not run: system 1's
types are set against rank N1 + N2/2, while in a disjoint pair they tie at N2 + N1/2
in system 2. Measured with this package (2026-12-03): disjoint systems of 100
and 1,000 types give D = 0.787 (α = 0), 0.856 (1/3), 0.935 (1), 1.012 (∞), and equal
sizes give 1.000 to 1.002. On the name data at α = 1/3, D is 0.514, 0.580 and 0.681
for 1895-1968, 1968-2018 and 1895-2018, against 0.577, 0.634 and 0.798 with the
disjoint ranks. Per-type order and shares of D are unchanged, since only one scalar
differs. `test_eq8_gives_one_for_disjoint_systems_only_when_they_are_equally_long`
pins the current behaviour. The weakest step is my reading of Eq. 8 and of the Rust
source. The paper's MATLAB was not consulted.

Exit: run `allotax.compute_allotax` on the 100 vs 1,000 case (Eq. 8 as coded
predicts 0.856 at α = 1/3) and read Eq. 8 in the published PDF, then keep parity or
change the normalization and say which in the notebook.

### No parity run against the lab's code

The numpy block is checked against hand arithmetic at α = 0, 1 and ∞ and against the
widget's JavaScript through node (`tests/test_core.py`), not against the lab's
`allotax` package on PyPI: installing it was blocked in the sessions that wrote this
(2026-12-03, 2026-12-04).

Exit: `allotax.compute_allotax` and `allotax_widget.rtd` agree per type on the
1968-2018 fixtures.

### Light theme only, partial browser check

The colours are fixed light-page defaults, so the widget stays light in marimo's or
Jupyter's dark theme. The widget was driven in headless Chromium against `marimo run`
inside the original lab repo, not as this package, and not in Jupyter, Firefox,
Safari, touch, or a WASM export.

Exit: dark defaults keyed to the host theme, and one selection driven in marimo and
JupyterLab from an installed wheel.
