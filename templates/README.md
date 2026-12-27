# Course repository templates

A starter for the `python` project kind, as a teacher's course repository holds it: `yukibana.json`, the sources,
`ASSIGNMENT.md`, and what the kind adds. Each is an ordinary Python project: outside Yukibana, `python -m venv .venv`,
`pip install -r requirements.txt`, then `python main.py` and `python -m pytest` do the same, on Python 3.14.

| Folder | Shows | Runs with |
| --- | --- | --- |
| [python](python) | Run with `input()`, public tests in `tests/`, a hidden test in `tests/hidden` | pytest 9.0.2, from `requirements.txt` |
| [python-plot](python-plot) | packages: a CSV file read with pandas and drawn with matplotlib | pandas 3.1.2, matplotlib 3.11.2 |

A new template needs no change to the IDE:

- **Run** starts `main.py`, in the project's folder, whatever file is being edited. A project without a `main.py` is a
  folder of separate programs: Run starts the Python file of the active editor.
- **Run Tests** starts `python -m pytest` when the project's Python has pytest (`requirements.txt` lists it), else
  `python -m unittest discover -v`. Both find test files by themselves, so hidden tests need no mention: pytest
  `test_*.py` in every folder, with `pytest.ini` or `pyproject.toml` if the project has one; unittest `test*.py` at the
  root and in packages only (a `tests` folder needs an `__init__.py`).
- `requirements.txt`, when there is one, is installed into the project's `.venv` when the project opens. It may not
  include a file under a hidden path (`-r tests/hidden/requirements.txt`): the build refuses it.
- `.venv`, `__pycache__` and `.pytest_cache` are in no archive: neither starter nor submission.

The layout (`main.py`, tests in `tests/test_*.py`, pytest 9.0.2) is the one a Yukibana Light project has, with one
difference: Light always has pytest, and here `requirements.txt` has to list it.

The package versions were each published at least 14 days before they were chosen, as the workspace's
`minimumReleaseAge` asks, and the IDE asks the same of pip on the student's computer: what these packages need
themselves (numpy, for one) is installed at its newest version that is 14 days old, and a version pinned here before
that age is not found. No file pins those, and nothing checks a hash.
