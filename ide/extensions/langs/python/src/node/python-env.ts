import * as path from 'path';

/** Returns the key `env` spells `PATH` with (Windows says `Path`). */
export function pathKeyOf(env: Record<string, string | undefined>): string {
    return Object.keys(env).find(k => k.toUpperCase() === 'PATH') ?? 'PATH';
}

/** Puts `binDir` first on the `PATH` of `env`, changing `env` itself; doing it twice adds it once. */
export function putFirstOnPath(env: Record<string, string | undefined>, binDir: string, delimiter: string = path.delimiter): void {
    const key = pathKeyOf(env);
    const current = env[key] ?? '';
    if (current.split(delimiter)[0] !== binDir) {
        env[key] = current === '' ? binDir : `${binDir}${delimiter}${current}`;
    }
}

/**
 * Returns what a program needs on top of the backend's environment `base` to run with the Python in `binDir`: the
 * `PATH`, UTF-8 for files and the terminal on every system (Python before 3.15 reads files in the Windows code page), and
 * nothing of another Python the student may have set up: conda's `PYTHONHOME`, a `PYTHONPATH`, and the packages of
 * `pip install --user`, which a Python outside a `.venv` would otherwise import.
 */
export function pythonEnv(binDir: string, venv: string | undefined, base: NodeJS.ProcessEnv = process.env, delimiter: string = path.delimiter): Record<string, string> {
    const key = pathKeyOf(base);
    const env: Record<string, string | undefined> = { [key]: base[key] };
    putFirstOnPath(env, binDir, delimiter);
    return { [key]: env[key] ?? binDir, PYTHONUTF8: '1', PYTHONHOME: '', PYTHONPATH: '', PYTHONNOUSERSITE: '1', VIRTUAL_ENV: venv ?? '' };
}
