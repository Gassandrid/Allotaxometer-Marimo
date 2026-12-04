import json
import shutil
import subprocess
from math import log, sqrt

import numpy as np
import pytest
import allotax_widget as ax
from allotax_widget.widget import HERE


def system(prefix, n):
    return {f"{prefix}{i}": n - i for i in range(n)}


def test_union_ranks_tie_fractionally_and_absent_types_come_last():
    c = ax.compare({"x": 3, "y": 2, "z": 2}, {"y": 5, "w": 1})
    assert c.types.tolist() == ["x", "y", "z", "w"]
    assert c.ranks.tolist() == [[1, 2.5, 2.5, 4], [3.5, 1, 3.5, 2]]
    assert c.ranks.sum(axis=1).tolist() == [10, 10]


def test_divergence_matches_hand_computation_at_three_alphas():
    # ranks: x (1, 4), y (2, 1), z (3, 2), w (4, 3); each system has 3 types, so Eq. 8 uses rank 4.5
    c = ax.compare({"x": 3, "y": 2, "z": 1}, {"y": 5, "z": 4, "w": 1})
    one = 2 * (sqrt(3 / 4) + sqrt(1 / 2) + sqrt(1 / 6) + sqrt(1 / 12)) \
        / (4 * (sqrt(1 - 1 / 4.5) + sqrt(1 / 2 - 1 / 4.5) + sqrt(1 / 3 - 1 / 4.5)))
    zero = (log(4) + log(2) + log(3 / 2) + log(4 / 3)) / (2 * (log(4.5) + log(4.5 / 2) + log(4.5 / 3)))
    infinite = (1 + 1 + 1 / 2 + 1 / 3) / (2 * (1 + 1 / 2 + 1 / 3))
    assert ax.rtd(c, 1).sum() == pytest.approx(one)
    assert ax.rtd(c, 0).sum() == pytest.approx(zero)
    assert ax.rtd(c, np.inf).sum() == pytest.approx(infinite)


@pytest.mark.parametrize("alpha", ax.ALPHAS)
def test_identical_systems_do_not_diverge_and_order_does_not_matter(alpha):
    a, b = system("a", 300), {**system("a", 200), **system("b", 150)}
    assert ax.rtd(ax.compare(a, a), alpha).sum() == 0
    assert ax.rtd(ax.compare(a, b), alpha).sum() == pytest.approx(ax.rtd(ax.compare(b, a), alpha).sum())


def test_eq8_gives_one_for_disjoint_systems_only_when_they_are_equally_long():
    # TECHNICAL_DEBT.md: Eq. 8 sets system 1's types against N1 + N2/2; their rank in system 2 is N2 + N1/2
    equal = ax.compare(system("a", 1000), system("b", 1000))
    unequal = ax.compare(system("a", 100), system("b", 1000))
    assert ax.rtd(equal, 1 / 3).sum() == pytest.approx(1, abs=1e-3)
    assert ax.rtd(unequal, 1 / 3).sum() == pytest.approx(0.856, abs=1e-3)


def test_queries_select_in_histogram_units():
    c = ax.compare({"x": 3, "y": 2, "z": 1}, {"y": 5, "z": 4, "w": 1})     # x fell 1 -> 4, the rest rose one rank
    names = lambda query, **k: c.types[ax.select(c, query, **k)].tolist()
    assert names({}) == []
    assert names({"box": {"shift": [-1, 0], "depth": [0, 1]}}) == ["x"]
    assert names({"box": {"shift": [0, 1], "depth": [0, 0.2]}}) == ["y"]
    assert names({"cells": [ax.cells(c)[:, 0].tolist()]}) == ["x"]
    assert names({"types": ["z", "absent"]}) == ["z"]
    assert names({"delta": ax.rtd(c, 1)[1]}, alpha=1) == ["x", "y"]
    with pytest.raises(KeyError):
        ax.select(c, {"lasso": []})


def test_cells_put_whole_decades_on_cell_edges():
    c = ax.Comparison.of(np.arange(1000), [np.arange(1000, 0, -1)] * 2)
    assert ax.cells(c)[0, [0, 9, 99, 999]].tolist() == [0, 15, 30, 45]


@pytest.mark.skipif(shutil.which("node") is None, reason="needs node")
def test_widget_script_computes_the_same_contributions_and_selections(tmp_path):
    rng = np.random.default_rng(0)
    c = ax.compare({f"t{i}": int(n) for i, n in enumerate(rng.zipf(1.6, 400))},
                   {f"t{i}": int(n) for i, n in enumerate(rng.zipf(1.6, 500), start=150)})
    widget = ax.Allotax()
    widget.show(c, ["a", "b"])
    queries = [{}, {"box": {"shift": [0.2, 3], "depth": [1, 2.5]}}, {"cells": ax.cells(c)[:, ::97].T.tolist()},
               {"types": ["t3", "t200", "absent"]}, {"delta": 0.002}]
    (tmp_path / "in.json").write_text(json.dumps({"data": widget.data, "alphas": widget.alphas, "queries": queries}))
    script = f"""
        import {{ readFileSync }} from "node:fs";
        import {{ contributions, pick }} from "{HERE / 'allotax.js'}";
        const {{ data, alphas, queries }} = JSON.parse(readFileSync("{tmp_path / 'in.json'}"));
        console.log(JSON.stringify(alphas.map(([label, value]) => {{
          const delta = contributions(data, value ?? Infinity);
          return {{ delta: [...delta], picked: queries.map((q) => [...pick(data, q, delta)]) }};
        }})));
    """
    run = subprocess.run(["node", "--input-type=module", "-e", script], capture_output=True, text=True, check=True)
    for alpha, got in zip(ax.ALPHAS, json.loads(run.stdout)):
        np.testing.assert_allclose(got["delta"], ax.rtd(c, alpha), rtol=1e-9, atol=1e-15)
        for query, mask in zip(queries, got["picked"]):
            assert mask == ax.select(c, query, alpha).astype(int).tolist(), (alpha, query)
    assert sum(json.loads(run.stdout)[4]["picked"][1]) > 10       # the box is not empty

