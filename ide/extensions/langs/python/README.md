# Python projects

A project is a Python one when its `yukibana.json` says `"kind": "python"`. The student installs nothing: when such a
project opens, the IDE

1. downloads Python (a pinned release of [python-build-standalone](https://github.com/astral-sh/python-build-standalone),
   checked against a SHA-256 in the source) to `~/.yukibana/toolchains`, or `YUKIBANA_TOOLCHAINS_DIR`, once per computer;
2. installs the project's `requirements.txt`, if there is one, into its `.venv`;
3. shows **Run** (`main.py`, or the active Python file in a project without one) and **Run Tests** (pytest if the
   project's Python has it, else `unittest`) in the toolbar. Both start Python in a terminal, without a shell, with this Python and these packages.

Completion and errors come from the bundled plugin `detachhead.basedpyright`.

## The `.venv`

`src/node/python-packages.ts` decides what happens to a project's `.venv` (`venvAction`, a table in its test):

| The `.venv` | `requirements.txt` lists packages | What the IDE does |
| --- | --- | --- |
| missing | yes | makes it, installs the list |
| made by the IDE, same Python, same list | yes | nothing |
| made by the IDE, same Python, another list | yes | `pip install -r` into it (a package taken off the list stays) |
| made by the IDE from another Python, or left half made by an interrupted `python -m venv` | yes | makes it again |
| not made by the IDE | either | uses it as it is, writes nothing |
| any | no | does not touch it; the project runs with it when it has a Python for this computer (the editor reads it too), else with the IDE's Python |

pip is started with `--uploaded-prior-to P14D`: no version younger than 14 days is installed, the listed packages'
own dependencies included, as `minimumReleaseAge` asks of this repository's dependencies. A version pinned before that
age is "not found"; the notification says why. An index that does not say when a version was published (some proxies)
makes pip refuse everything, so the install is then done again without the rule, and the output channel says so.

"Made by the IDE" means the folder holds `.yukibana-install`, which names the Python it was made from and the SHA-256
of the list installed. The path of that Python is part of it because a `.venv` only works where it was made: a folder
synchronised between two computers gets its `.venv` made again instead of failing with "No Python at ...".

## Where things are

- `src/common/python-distribution.ts`: the release and its six checksums. To move to another Python, change the
  version, the build and the checksums, which the release publishes in its `SHA256SUMS`. Dependabot does not see it.
- `src/node/toolchain-installer.ts`, `toolchain-cleanup.ts`: download, check, unpack, move into place; removal of
  abandoned work folders and of releases unused for 30 days. Nothing in them is about Python: they follow the installer
  of the TypeScript pull request (#180), to be shared when that one is taken up again.
- `src/node/python-toolchain-manager.ts`: the one install every window shares; puts Python first on the backend's
  `PATH` at start, where the language server looks for it, and marks it `EXTERNALLY-MANAGED` (PEP 668), so that its
  pip refuses to install into it, with a pointer to `requirements.txt`, instead of changing the Python every project
  shares.
- `src/node/python-env.ts`: the environment of a run (`PYTHONUTF8`, no `PYTHONHOME`, `PYTHONPATH` or user packages).
- `src/browser/python-project-service.ts`: prepare at open, Run, Run Tests, the progress notification.
- `src/browser/python-message-middleware.ts`: hides Theia's "task exited with code" notifications for these two tasks.

## Not done

No debugger. Test results are not in the Testing view, nor in an exam's live telemetry. Only `requirements.txt` is
read (no `pyproject.toml`, no lock file with hashes), and of that file only its own text: a change in a file it
includes with `-r` installs nothing. A terminal is not set up for the project: its `python` is whatever the student's
shell finds (a login shell on macOS puts the system's folders before the IDE's Python), without the project's `.venv`.
A window a program opens (matplotlib) shows on the computer the backend runs on: fine in the desktop app, nowhere in a
browser served from elsewhere. The end-to-end tests pass on the three systems of the CI (Linux and Windows on x64,
macOS on Apple silicon). Intel Macs, arm64 Linux and arm64 Windows have their checksums and their paths, and no test
run; neither has what is written for a student's Windows computer (a file an antivirus still reads, an install cut
short), which only the unit tests cover, and not on Windows.
