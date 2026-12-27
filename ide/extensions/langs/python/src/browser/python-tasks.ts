import type { ProcessTaskConfiguration } from '@theia/task/lib/common/process/task-protocol';
import { PanelKind, RevealKind } from '@theia/task/lib/common/task-protocol';
import type { PythonToolchain } from '../common/python-toolchain-protocol';

/** The program of a project: the file Run starts, as in Yukibana Light. */
export const MAIN = 'main.py';

/**
 * Returns the file Run starts: the project's `main.py` when it has one (`hasMain`), whatever file is being edited, so
 * that Run on a module that only defines functions does not start it and show nothing. A project without one is a
 * folder of separate programs: Run starts `active`, the active editor's path in the project, if it is a Python file.
 * Returns undefined when there is nothing to run.
 */
export function programToRun(active: string | undefined, hasMain: boolean): string | undefined {
    if (hasMain) {
        return MAIN;
    }
    return active !== undefined && /\.pyw?$/i.test(active) ? active : undefined;
}

/**
 * Returns the arguments that run the project's tests: pytest when the project's Python can import it (`pytest`, the
 * backend's answer), else the standard library's unittest. Both find test files by themselves: pytest `test_*.py` in
 * every folder, with the project's own configuration (`pytest.ini`, `pyproject.toml`); unittest `test*.py` at the root
 * and in packages only, so not in a `tests` folder without an `__init__.py`.
 */
export function testArguments(pytest: boolean): string[] {
    return pytest ? ['-m', 'pytest'] : ['-m', 'unittest', 'discover', '-v'];
}

/**
 * Returns the task, labelled `label`, that runs `python` with `args` in the project at `root` (a `file:` URI): started
 * directly (no shell, so no quoting differs between platforms), in a terminal shared with the task's next run, cleared
 * for it, and focused, so that a program that calls `input()` reads what the student types without a click.
 */
export function pythonTask(label: string, args: string[], toolchain: PythonToolchain, root: string): ProcessTaskConfiguration {
    return {
        type: 'process',
        label,
        _scope: root,
        command: toolchain.python,
        args,
        options: { cwd: '${workspaceFolder}', env: { ...toolchain.env } },
        presentation: { reveal: RevealKind.Always, focus: true, panel: PanelKind.Shared, clear: true, echo: false, showReuseMessage: false },
        problemMatcher: [],
    };
}
