import { expect, test } from 'vitest';
import { putFirstOnPath, pythonEnv } from './python-env';

test('puts the folder first on the PATH once, as the system spells it', () => {
    const env = { Path: 'C:\\Windows' };
    putFirstOnPath(env, 'C:\\py', ';');
    putFirstOnPath(env, 'C:\\py', ';');
    expect(env).toEqual({ Path: 'C:\\py;C:\\Windows' });
});

test("does not change the base environment, and clears another Python's variables", () => {
    const base = { PATH: '/usr/bin', PYTHONPATH: '/conda/lib', PYTHONHOME: '/conda' };
    expect(pythonEnv('/py/bin', '/project/.venv', base, ':')).toEqual({
        PATH: '/py/bin:/usr/bin',
        PYTHONUTF8: '1',
        PYTHONHOME: '',
        PYTHONPATH: '',
        PYTHONNOUSERSITE: '1',
        VIRTUAL_ENV: '/project/.venv',
    });
    expect(base.PATH).toBe('/usr/bin');
});
