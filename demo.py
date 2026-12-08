import marimo

__generated_with = "0.25.2"
app = marimo.App(width="medium", app_title="Allotaxonometer")

with app.setup:
    import hashlib
    import json
    from functools import cache
    from pathlib import Path
    from urllib.request import urlopen

    import marimo as mo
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
    PAIRS = {
        f"boys' names {a} and {b}": (a, b)
        for a, b in ((1895, 1968), (1968, 2018), (1895, 2018))
    }
    OWN = "your own counts"


@app.cell(hide_code=True)
def _():
    mo.md(r"""
    # Allotaxonometer

    Drag a region, brush cells, click a contour or click names in the list, and the selection
    comes back to Python below. Double--click clears.
    """)
    return


@app.cell(hide_code=True)
def _():
    source = mo.ui.radio([*PAIRS, OWN], value="boys' names 1968 and 2018", inline=True)
    text1, text2 = (
        mo.ui.text_area(
            placeholder="\n".join(
                [
                    "name,count",
                    *(f"{_n},{_c}" for _n, _c in list(names(_y).items())[:5]),
                    "…",
                ]
            ),
            rows=7,
            full_width=True,
        )
        for _y in (1968, 2018)
    )
    file1, file2 = (
        mo.ui.file(filetypes=list(ax.READERS), label="or a .csv, .json or .txt file")
        for _ in range(2)
    )
    source
    return file1, file2, source, text1, text2


@app.cell(hide_code=True)
def _(file1, file2, source, text1, text2):
    (
        mo.hstack(
            [mo.vstack([text1, file1]), mo.vstack([text2, file2])], widths="equal"
        )
        if source.value == OWN
        else None
    )
    return


@app.cell
def _():
    widget = mo.ui.anywidget(ax.Allotax())
    widget
    return (widget,)


@app.cell
def _(file1, file2, source, text1, text2, widget):
    if source.value == OWN:
        titles, _systems = map(
            list, zip(given(1, text1, file1), given(2, text2, file2), strict=True)
        )
        mo.stop(not all(_systems))
        if titles[0] == titles[1]:
            titles[1] += " (2)"
    else:
        titles = PAIRS[source.value]
        _systems = [names(_y) for _y in titles]
    comparison = ax.compare(*_systems)
    widget.show(comparison, titles)  # the widget keeps its alpha and selection
    return comparison, titles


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
def _(alpha, comparison, delta, picked, titles):
    mo.stop(not picked.any())
    _shares = [
        _d[picked].sum() / _d.sum()
        for _d in (ax.rtd(comparison, _a) for _a in ax.ALPHAS)
    ]
    _labels = [ax.label(_a) for _a in ax.ALPHAS]
    _figure = go.Figure(
        [
            go.Scatter(
                x=_labels,
                y=_shares,
                mode="lines+markers",
                line={"color": "#303B49", "width": 1.5},
                marker={"size": 5},
                hovertemplate="α = %{x}<br>%{y:.1%}<extra></extra>",
            ),
            go.Scatter(
                x=[ax.label(alpha)],
                y=[_shares[ax.ALPHAS.index(alpha)]],
                mode="markers",
                marker={"size": 12, "color": "#CE9A43"},
                hoverinfo="skip",
            ),
        ]
    )
    _figure.update_layout(
        template="simple_white",
        height=280,
        showlegend=False,
        margin={"t": 10, "b": 40, "l": 60, "r": 10},
        xaxis={"type": "category", "title": "α"},
        yaxis={"title": "share of D", "tickformat": ".0%", "rangemode": "tozero"},
    )
    _rows = pd.DataFrame(
        {
            "type": comparison.types[picked],
            f"rank {titles[0]}": comparison.ranks[0, picked],
            f"rank {titles[1]}": comparison.ranks[1, picked],
            "share of D": delta[picked] / delta.sum(),
        }
    ).sort_values("share of D", ascending=False, ignore_index=True)
    mo.vstack(
        [
            mo.md(
                "The same selection's share of D at every α on the dial, with the current α in ochre."
            ),
            mo.hstack(
                [
                    _figure,
                    mo.ui.table(
                        _rows,
                        selection=None,
                        page_size=8,
                        show_column_summaries=False,
                        show_data_types=False,
                        show_download=False,
                        format_mapping={"share of D": "{:.2%}".format},
                    ),
                ],
                widths=[1, 1.2],
            ),
        ]
    )
    return


@app.function(hide_code=True)
@cache
def names(year):
    """{name: count} for one year, checked against its pinned SHA-256."""
    with urlopen(f"{SOURCE}/boys-{year}.json", timeout=60) as response:
        raw = response.read()
    assert (
        hashlib.sha256(raw).hexdigest() == SHA256[year]
    ), f"boys-{year}.json changed upstream"
    return ax.read("names.json", raw)


@app.function(hide_code=True)
def given(i, text, upload):
    """A title and a {type: count} system of your own: the uploaded file if there is one, otherwise the pasted rows, read as a CSV."""
    if upload.value:
        return Path(upload.value[0].name).stem, ax.read(
            upload.value[0].name, upload.value[0].contents
        )
    return f"system {i}", ax.read("pasted.csv", text.value.encode())


if __name__ == "__main__":
    app.run()
