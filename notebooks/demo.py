import marimo

__generated_with = "0.25.2"
app = marimo.App(width="medium", app_title="Allotaxonometer")

with app.setup:
    import hashlib
    import json
    from functools import cache
    from urllib.request import urlopen

    import marimo as mo
    import numpy as np
    import pandas as pd
    import plotly.graph_objects as go

    import allotax_widget as ax

    # US boys' name counts: the Vermont Complex Systems allotaxonometer's own test fixtures (MIT)
    SOURCE = "https://raw.githubusercontent.com/Vermont-Complex-Systems/allotaxonometer-ui/b6c9d5b9c98ded92977b52a03bf5ceacefb7c4b4/tests/fixtures"
    SHA256 = {
        1895: "5f8a97e2ef564ea1a2ef166810969283ac8e0038133c196c6e7db24135d33987",
        1968: "644bd951e3c5c9e7850caa91a43e5e116aeafa940997956fd41b581f057b7a02",
        2018: "8c9667839f06fdc0dcd0e6e1b43829c14cd8a6b195616df415e68dc7d4f6f43a",
    }
    PAIRS = {"1895 and 1968": (1895, 1968), "1968 and 2018": (1968, 2018), "1895 and 2018": (1895, 2018)}


@app.cell(hide_code=True)
def _():
    mo.md(r"""
    # Allotaxonometer

    Two ranked lists of the same kind of thing (words in two corpora, names given in two
    years, species in two samples) differ in which types changed rank and by how much.
    Rank-turbulence divergence (Dodds et al. 2023) gives each type $\tau$ a share

    $$\delta D^{\mathrm R}_{\alpha,\tau} = \frac{1}{\mathcal N_\alpha}\,\frac{\alpha+1}{\alpha}
    \left|\frac{1}{r_{\tau,1}^{\alpha}} - \frac{1}{r_{\tau,2}^{\alpha}}\right|^{1/(\alpha+1)},$$

    where $r_{\tau,1}$ and $r_{\tau,2}$ are its ranks in the two systems. The shares sum to
    $D^{\mathrm R}_\alpha$, which is 0 for identical lists and near 1 for lists with no type in
    common. At $\alpha \to 0$ a type counts by $|\log(r_1/r_2)|$, so the long tail of rare types
    dominates; as $\alpha$ grows the top of each list takes over.

    The histogram places every type at its two ranks, rotated so the vertical is depth in the
    lists and the horizontal is which system it ranks higher in. Contours join rank pairs with
    equal share at the current $\alpha$. Drag a region, brush cells, click a contour or click
    names in the list; double-click clears.
    """)
    return


@app.cell(hide_code=True)
def _():
    pair = mo.ui.radio(list(PAIRS), value="1968 and 2018", inline=True, label="Boys' names in")
    pair
    return (pair,)


@app.cell
def _():
    widget = mo.ui.anywidget(ax.Allotax())
    widget
    return (widget,)


@app.cell
def _(pair, widget):
    years = PAIRS[pair.value]
    comparison = ax.compare(*(names(y) for y in years))
    widget.show(comparison, years)    # the widget keeps its alpha and selection
    return comparison, years


@app.cell
def _(comparison, widget):
    alpha = widget.alpha
    delta = ax.rtd(comparison, alpha)
    picked = widget.picked(comparison)
    mo.md(rf"""
    `widget.query` is `{json.dumps(widget.query)}`. It picks {picked.sum():,} of
    {len(picked):,} types, which carry {delta[picked].sum() / delta.sum():.1%} of
    $D^{{\mathrm R}}_{{{ax.label(alpha)}}}$ = {delta.sum():.3f}.
    """)
    return alpha, delta, picked


@app.cell(hide_code=True)
def _(alpha, comparison, delta, picked, years):
    mo.stop(not picked.any())
    _shares = [_d[picked].sum() / _d.sum() for _d in (ax.rtd(comparison, _a) for _a in ax.ALPHAS)]
    _labels = [ax.label(_a) for _a in ax.ALPHAS]
    _figure = go.Figure([
        go.Scatter(x=_labels, y=_shares, mode="lines+markers", line={"color": "#303B49", "width": 1.5},
                   marker={"size": 5}, hovertemplate="α = %{x}<br>%{y:.1%}<extra></extra>"),
        go.Scatter(x=[ax.label(alpha)], y=[_shares[ax.ALPHAS.index(alpha)]], mode="markers",
                   marker={"size": 12, "color": "#CE9A43"}, hoverinfo="skip"),
    ])
    _figure.update_layout(template="simple_white", height=280, showlegend=False, margin={"t": 10, "b": 40, "l": 60, "r": 10},
                          xaxis={"type": "category", "title": "α"},
                          yaxis={"title": "share of D", "tickformat": ".0%", "rangemode": "tozero"})
    _rows = pd.DataFrame({
        "type": comparison.types[picked],
        f"rank {years[0]}": comparison.ranks[0, picked], f"rank {years[1]}": comparison.ranks[1, picked],
        "share of D": delta[picked] / delta.sum(),
    }).sort_values("share of D", ascending=False, ignore_index=True)
    mo.vstack([
        mo.md("The same selection's share of D at every α on the dial, with the current α in ochre."),
        mo.hstack([_figure, mo.ui.table(_rows, selection=None, page_size=8, show_column_summaries=False,
                                        show_data_types=False, show_download=False,
                                        format_mapping={"share of D": "{:.2%}".format})], widths=[1, 1.2]),
    ])
    return


@app.function(hide_code=True)
@cache
def names(year):
    """{name: count} for one year, checked against its pinned SHA-256."""
    with urlopen(f"{SOURCE}/boys-{year}.json", timeout=60) as response:
        raw = response.read()
    assert hashlib.sha256(raw).hexdigest() == SHA256[year], f"boys-{year}.json changed upstream"
    return {row["types"]: row["counts"] for row in json.loads(raw)}


if __name__ == "__main__":
    app.run()
