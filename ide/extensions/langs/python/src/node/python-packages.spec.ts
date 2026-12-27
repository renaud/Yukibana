import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import {
    INSTALL_STAMP,
    installPackages,
    InstallStamp,
    listsPackages,
    parseStamp,
    PIP_OPTIONS,
    stampOf,
    VenvAction,
    venvAction,
    venvPython,
    withoutControlSequences,
} from './python-packages';

const wanted = stampOf('/tools/python-1/bin/python3', 'python-1', 'pandas');

test('a stamp changes with the list, the release and the place of Python, and is read back', () => {
    expect(stampOf('/tools/python-1/bin/python3', 'python-1', 'pandas')).toEqual(wanted);
    expect(stampOf('/tools/python-1/bin/python3', 'python-1', 'pandas\nmatplotlib').requirements).not.toBe(wanted.requirements);
    expect(parseStamp(JSON.stringify(wanted))).toEqual(wanted);
    for (const text of [undefined, '', 'not json', '[]', '{"python":"/p"}', `${wanted.requirements}\n`]) {
        expect(parseStamp(text)).toBeUndefined();
    }
});

test("pip's output is shown without what it writes for a terminal", () => {
    expect(PIP_OPTIONS).toEqual(expect.arrayContaining(['--no-input', '--no-color', '--prefer-binary', '--uploaded-prior-to', 'P14D']));
    expect(withoutControlSequences('\u001b[2K \u001b[31mERROR: No matching distribution\u001b[0m\u001b[?25h\n')).toBe(' ERROR: No matching distribution\n');
});

test('a list of comments lists no packages', () => {
    expect(listsPackages('\n# pandas\n')).toBe(false);
    expect(listsPackages('# data\npandas\n')).toBe(true);
});

test('only a .venv the IDE made is written to or made again', () => {
    const cases: [exists: boolean, hasPython: boolean, stamp: InstallStamp | undefined, wanted: InstallStamp | undefined, action: VenvAction][] = [
        // No .venv.
        [false, false, undefined, undefined, 'none'],
        [false, false, undefined, wanted, 'create'],
        // Somebody else's: used as it is, whatever requirements.txt says.
        [true, true, undefined, wanted, 'kept'],
        [true, true, undefined, undefined, 'kept'],
        [true, false, undefined, wanted, 'refuse'],
        [true, false, undefined, undefined, 'none'],
        // The IDE's.
        [true, true, wanted, wanted, 'up-to-date'],
        // No list any more: what it holds is still what the editor reads, so the program runs with it too.
        [true, true, wanted, undefined, 'kept'],
        [true, false, wanted, undefined, 'none'],
        [true, true, { ...wanted, requirements: 'another list' }, wanted, 'install'],
        [true, true, { ...wanted, requirements: '' }, wanted, 'install'],
        [true, true, { ...wanted, release: 'python-0' }, wanted, 'recreate'],
        [true, true, { ...wanted, python: 'C:\\Users\\other\\python.exe' }, wanted, 'recreate'],
        [true, false, wanted, wanted, 'recreate'],
    ];
    for (const [exists, hasPython, stamp, want, action] of cases) {
        expect(venvAction({ exists, python: hasPython, stamp }, want), JSON.stringify({ exists, hasPython, stamp, want })).toBe(action);
    }
});

let root: string;
let log: string;
let python: string;
beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'yukibana-project-'));
    log = path.join(root, 'commands.log');
    // A `python` that writes down its arguments, and whose `-m venv <folder>` puts itself in the folder as its `python`.
    python = path.join(root, 'fake-python');
    await fs.writeFile(python, `#!/bin/sh\necho "$@" >> "${log}"\nif [ "$2" = "venv" ]; then mkdir -p "$3/bin" && cp "$0" "$3/bin/python"; fi\n`, { mode: 0o755 });
});
afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
});

/** The commands the fake Python was started with since the last call. */
async function commands(): Promise<string[]> {
    const lines = (await fs.readFile(log, 'utf8').catch(() => '')).split('\n').filter(line => line !== '');
    await fs.rm(log, { force: true });
    return lines;
}

/** The command line pip is started with. */
const PIP = `-m pip install ${PIP_OPTIONS.join(' ')} -r requirements.txt`;

const install = (release = 'python-1'): Promise<VenvAction> =>
    installPackages({ root, python, release, env: { PATH: process.env['PATH'] ?? '' }, onProgress: () => undefined, onOutput: () => undefined });

test.skipIf(process.platform === 'win32')('makes the .venv once, installs into it when the list changes, and makes it again for another Python', async () => {
    const venv = path.join(root, '.venv');
    expect(await install()).toBe('none');
    expect(await commands()).toEqual([]);

    await fs.writeFile(path.join(root, 'requirements.txt'), 'pytest==9.0.2\n');
    expect(await install()).toBe('create');
    expect(await commands()).toEqual([`-m venv ${venv}`, PIP]);
    expect(parseStamp(await fs.readFile(path.join(venv, INSTALL_STAMP), 'utf8'))).toEqual(stampOf(python, 'python-1', 'pytest==9.0.2\n'));
    expect(await install()).toBe('up-to-date');
    expect(await commands()).toEqual([]);

    await fs.writeFile(path.join(venv, 'kept'), '');
    await fs.writeFile(path.join(root, 'requirements.txt'), 'pytest==9.0.2\npandas\n');
    expect(await install()).toBe('install');
    expect(await commands()).toEqual([PIP]);
    expect(await fs.readdir(venv)).toContain('kept');

    expect(await install('python-2')).toBe('recreate');
    expect((await commands())[0]).toBe(`-m venv ${venv}`);
    expect(await fs.readdir(venv)).not.toContain('kept');
});

test.skipIf(process.platform === 'win32')('makes again a .venv whose stamp cannot be read, which an earlier version or a crash left', async () => {
    const venv = path.join(root, '.venv');
    await fs.mkdir(path.join(venv, 'bin'), { recursive: true });
    await fs.writeFile(path.join(venv, 'bin', 'python'), 'old');
    await fs.writeFile(path.join(venv, INSTALL_STAMP), 'c0ffee\n');
    await fs.writeFile(path.join(root, 'requirements.txt'), 'pytest\n');
    expect(await install()).toBe('recreate');
    expect(await fs.readFile(path.join(venv, 'bin', 'python'), 'utf8')).not.toBe('old');
});

test.skipIf(process.platform === 'win32')('says why pip may have found no version, after the end of what pip said', async () => {
    await fs.writeFile(
        python,
        '#!/bin/sh\nif [ "$2" = "venv" ]; then mkdir -p "$3/bin" && cp "$0" "$3/bin/python"; exit 0; fi\necho "ERROR: No matching distribution found for pandas==99"\nexit 1\n',
        { mode: 0o755 },
    );
    await fs.writeFile(path.join(root, 'requirements.txt'), 'pandas==99\n');
    await expect(install()).rejects.toThrow(
        "pip could not install the project's packages (exit 1).\nERROR: No matching distribution found for pandas==99\nYukibana installs only versions published at least 14 days ago.",
    );
    // The .venv is there, and the next try installs into it.
    expect(parseStamp(await fs.readFile(path.join(root, '.venv', INSTALL_STAMP), 'utf8'))?.requirements).toBe('');
});

test.skipIf(process.platform === 'win32')('makes again a .venv whose making was interrupted, instead of installing into half of one', async () => {
    // A `python -m venv` that puts its python in place and fails before pip is there.
    await fs.writeFile(python, '#!/bin/sh\nif [ "$2" = "venv" ]; then mkdir -p "$3/bin" && cp "$0" "$3/bin/python"; fi\nexit 1\n', { mode: 0o755 });
    await fs.writeFile(path.join(root, 'requirements.txt'), 'pytest\n');
    await expect(install()).rejects.toThrow(/The \.venv folder could not be made/);
    expect(await fs.readFile(path.join(root, '.venv', INSTALL_STAMP), 'utf8')).toBe('');
    await expect(install()).rejects.toThrow(/The \.venv folder could not be made/);
});

test.skipIf(process.platform === 'win32')('installs without the age rule from an index that does not say when a version was published', async () => {
    const script = [
        '#!/bin/sh',
        `echo "$@" >> "${log}"`,
        'if [ "$2" = "venv" ]; then mkdir -p "$3/bin" && cp "$0" "$3/bin/python"; exit 0; fi',
        'case "$*" in *uploaded-prior-to*) echo "ERROR: Index https://proxy.example/simple/ does not provide upload-time metadata."; exit 1;; esac',
    ];
    await fs.writeFile(python, script.join('\n') + '\n', { mode: 0o755 });
    await fs.writeFile(path.join(root, 'requirements.txt'), 'pytest\n');
    const said: string[] = [];
    const action = await installPackages({
        root,
        python,
        release: 'python-1',
        env: { PATH: process.env['PATH'] ?? '' },
        onProgress: () => undefined,
        onOutput: text => said.push(text),
    });
    expect(action).toBe('create');
    const pips = (await commands()).filter(command => command.startsWith('-m pip'));
    expect(pips).toEqual([PIP, PIP.replace(' --uploaded-prior-to P14D', '')]);
    expect(said.join('')).toMatch(/installing without the 14 days rule/);
});

test('does not take a file named .venv for its own', async () => {
    await fs.writeFile(path.join(root, '.venv'), 'not a folder');
    await fs.writeFile(path.join(root, 'requirements.txt'), 'pytest\n');
    await expect(install()).rejects.toThrow(/was not made by Yukibana/);
    expect(await fs.readFile(path.join(root, '.venv'), 'utf8')).toBe('not a folder');
});

test('leaves a .venv it did not make exactly as it is', async () => {
    const venv = path.join(root, '.venv');
    const own = venvPython(venv).python;
    await fs.mkdir(path.dirname(own), { recursive: true });
    await fs.writeFile(path.join(venv, 'pyvenv.cfg'), 'home = /somewhere/else\n');
    await fs.writeFile(path.join(root, 'requirements.txt'), 'pytest\n');
    // Without a Python for this computer its packages cannot be installed, and it is not removed to make room.
    await expect(install()).rejects.toThrow(/was not made by Yukibana/);
    await fs.writeFile(own, 'theirs');
    expect(await install()).toBe('kept');
    expect(await commands()).toEqual([]);
    expect((await fs.readdir(venv)).sort()).toEqual([path.basename(path.dirname(own)), 'pyvenv.cfg']);
    expect(await fs.readFile(own, 'utf8')).toBe('theirs');
});
