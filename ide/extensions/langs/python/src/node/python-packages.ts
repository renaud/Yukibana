import { spawn } from 'child_process';
import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';
import { isFile, messageOf } from './toolchain-installer';

/** The file at a project's root that lists its packages, as pip reads it. */
export const REQUIREMENTS = 'requirements.txt';
/** The folder at a project's root its packages are installed in. */
export const VENV = '.venv';
/** The file, in a `.venv` the IDE made, that says what its packages were installed with. */
export const INSTALL_STAMP = '.yukibana-install';

/** What {@link installPackages} works with. */
export interface PackageInstallOptions {
    /** The project's folder. */
    readonly root: string;
    /** The `python` executable the IDE installed, and its folder's name, which changes with every release. */
    readonly python: string;
    readonly release: string;
    readonly env: Record<string, string>;
    /** Told once, when something is about to be installed. */
    readonly onProgress: () => void;
    /** Told what `venv` and pip print. */
    readonly onOutput: (text: string) => void;
}

/** What the packages of a `.venv` were installed with: the stamp file holds it as JSON. */
export interface InstallStamp {
    /** The `python` executable the `.venv` was made from: a `.venv` only works where that one is. */
    readonly python: string;
    /** That Python's release folder. */
    readonly release: string;
    /**
     * The SHA-256 of the `requirements.txt` installed, or `''` while nothing is installed yet. Of that file only: a
     * change in a file it includes (`-r`) is not seen.
     */
    readonly requirements: string;
}

/**
 * What a project's packages need:
 *
 * - `none`: the project lists no packages and has no `.venv` that works here, and runs with the Python the IDE
 *   installed;
 * - `kept`: its `.venv` is used as it is, and nothing is installed into it or removed from it: it was not made by the
 *   IDE (the teacher's own, made with other tools), or the project lists no packages any more, and the editor still
 *   reads the ones it has;
 * - `refuse`: a `.venv` the IDE did not make has no Python for this computer, and the project lists packages;
 * - `up-to-date`: the IDE's `.venv` holds what `requirements.txt` lists;
 * - `install`: `requirements.txt` changed since, so pip installs it into the same `.venv`;
 * - `create`: there is no `.venv`;
 * - `recreate`: the IDE's `.venv` was made from another Python (an IDE update, the folder copied or synchronised from
 *   another computer) or was left half made, so it is made again from nothing.
 */
export type VenvAction = 'none' | 'kept' | 'refuse' | 'up-to-date' | 'install' | 'create' | 'recreate';

/**
 * How many days a version of a package has been on PyPI before pip installs it on a student's computer: the
 * `minimumReleaseAge` the workspace asks of its own dependencies (CONTRIBUTING.md), for the same reason. It holds for
 * what the listed packages depend on too, which no `requirements.txt` pins.
 */
export const MINIMUM_PACKAGE_AGE_DAYS = 14;

/**
 * How pip is asked to install: nothing asked on the keyboard, no colours and no progress bar (its output goes to a
 * channel and a notification, not to a terminal), a built package (a wheel) rather than a newer one it would have to
 * compile, since a student's computer has no compiler, and no version younger than {@link MINIMUM_PACKAGE_AGE_DAYS}.
 */
export const PIP_OPTIONS: readonly string[] = [
    '--disable-pip-version-check',
    '--no-input',
    '--no-color',
    '--progress-bar',
    'off',
    '--prefer-binary',
    '--uploaded-prior-to',
    `P${MINIMUM_PACKAGE_AGE_DAYS}D`,
];

/** The two of {@link PIP_OPTIONS} that ask for the age, and what pip says of an index that does not give it. */
const AGE_OPTIONS: readonly string[] = PIP_OPTIONS.slice(-2);
const NO_UPLOAD_TIME = /does not provide upload-time metadata/;

/** What a failed install is told when pip found no version: pip lists the versions it may install, and not why one is missing. */
const TOO_YOUNG = `Yukibana installs only versions published at least ${MINIMUM_PACKAGE_AGE_DAYS} days ago.`;

/** A project's `.venv` as it is found: whether anything of that name is there, has a `python`, and the IDE's stamp. */
export interface VenvState {
    readonly exists: boolean;
    readonly python: boolean;
    readonly stamp: InstallStamp | undefined;
}

/** Returns the `python` of the virtual environment at `venv`, and the folder it is in. */
export function venvPython(venv: string, platform: string = process.platform): { python: string; binDir: string } {
    const windows = platform === 'win32';
    const binDir = path.join(venv, windows ? 'Scripts' : 'bin');
    return { binDir, python: path.join(binDir, windows ? 'python.exe' : 'python') };
}

/** Returns the stamp of packages installed from `requirements` by `python`, the executable of the release `release`. */
export function stampOf(python: string, release: string, requirements: string): InstallStamp {
    return { python, release, requirements: createHash('sha256').update(requirements).digest('hex') };
}

/**
 * The stamp of a `.venv` whose stamp file is there and cannot be read (cut short by a crash, or written by an earlier
 * version of this extension): the folder is the IDE's, and matches no Python, so it is made again.
 */
const UNREADABLE: InstallStamp = { python: '', release: '', requirements: '' };

/** Returns the stamp `text` holds, or undefined when it holds none. */
export function parseStamp(text: string | undefined): InstallStamp | undefined {
    try {
        const value: unknown = JSON.parse(text ?? '');
        if (typeof value === 'object' && value !== null) {
            const [python, release, requirements] = ['python', 'release', 'requirements'].map((key): unknown => Reflect.get(value, key));
            if (typeof python === 'string' && typeof release === 'string' && typeof requirements === 'string') {
                return { python, release, requirements };
            }
        }
    } catch {
        // Not JSON: not a stamp.
    }
    return undefined;
}

/**
 * Returns what to do with a `.venv` found as `state` for a project that wants `wanted`, or lists no packages when
 * `wanted` is undefined. Only a `.venv` with the IDE's stamp is ever written to or removed.
 */
export function venvAction(state: VenvState, wanted: InstallStamp | undefined): VenvAction {
    const { exists, python, stamp } = state;
    if (wanted === undefined) {
        return exists && python ? 'kept' : 'none';
    }
    if (exists && stamp === undefined) {
        return python ? 'kept' : 'refuse';
    }
    if (!exists) {
        return 'create';
    }
    if (!python || stamp?.python !== wanted.python || stamp.release !== wanted.release) {
        return 'recreate';
    }
    return stamp.requirements === wanted.requirements ? 'up-to-date' : 'install';
}

/**
 * Brings the project's `.venv` in line with its `requirements.txt`, as {@link venvAction} says, and returns what it
 * said. pip only adds: a package taken off the list stays in the `.venv` until that is made again. Rejects with a
 * sentence and the end of pip's output.
 */
export async function installPackages(options: PackageInstallOptions): Promise<VenvAction> {
    const { root, python, release, env, onProgress, onOutput } = options;
    const requirements = await fs.readFile(path.join(root, REQUIREMENTS), 'utf8').catch(() => undefined);
    const wanted = requirements !== undefined && listsPackages(requirements) ? stampOf(python, release, requirements) : undefined;
    const venv = path.join(root, VENV);
    const stampFile = path.join(venv, INSTALL_STAMP);
    const own = venvPython(venv).python;
    const state: VenvState = {
        // Whatever is there, a file or a link too: only what holds the stamp is the IDE's to remove.
        exists: await fs.lstat(venv).then(
            () => true,
            () => false,
        ),
        python: await isFile(own),
        stamp: await fs.readFile(stampFile, 'utf8').then(
            text => parseStamp(text) ?? UNREADABLE,
            () => undefined,
        ),
    };
    const action = venvAction(state, wanted);
    if (wanted === undefined || action === 'none' || action === 'kept' || action === 'up-to-date') {
        return action;
    }
    if (action === 'refuse') {
        throw new Error(
            `This project's ${VENV} folder was not made by Yukibana and has no Python for this computer, so the packages of ${REQUIREMENTS} cannot be installed. Delete or rename the folder, then try again.`,
        );
    }
    onProgress();
    if (action === 'create' || action === 'recreate') {
        /** Says the folder is the IDE's and not whole: whatever interrupts what follows, the next call makes it again. */
        const claim = async (): Promise<void> => {
            await fs.mkdir(venv, { recursive: true });
            await fs.writeFile(stampFile, '');
        };
        try {
            // On Windows a file a program still has open cannot be removed, for a moment (a virus scanner) or for long.
            await fs.rm(venv, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
            await claim();
        } catch (e) {
            // The stamp may be among what was removed: without it the rest would pass for somebody else's.
            await claim().catch(() => undefined);
            throw new Error(`The ${VENV} folder could not be made again (is a program of this project still running?): ${messageOf(e)}`);
        }
        await check(run(python, ['-m', 'venv', venv], root, env, onOutput), `The ${VENV} folder could not be made`);
        // Whole, with pip in it and nothing installed yet: a failure from here on is pip's, and tried again in place.
        await fs.writeFile(stampFile, JSON.stringify({ ...wanted, requirements: '' }));
    }
    const pip = (flags: readonly string[]): Promise<{ code: number; text: string }> => run(own, ['-m', 'pip', 'install', ...flags, '-r', REQUIREMENTS], root, env, onOutput);
    let installed = await pip(PIP_OPTIONS);
    if (installed.code !== 0 && NO_UPLOAD_TIME.test(installed.text)) {
        // pip then refuses every package: the age cannot be asked of an index that does not tell it (a school's proxy).
        onOutput(`This index does not say when a version was published: installing without the ${MINIMUM_PACKAGE_AGE_DAYS} days rule.\n`);
        installed = await pip(PIP_OPTIONS.filter(option => !AGE_OPTIONS.includes(option)));
    }
    await check(Promise.resolve(installed), "pip could not install the project's packages", text => (/No matching distribution found/.test(text) ? TOO_YOUNG : undefined));
    await fs.writeFile(stampFile, JSON.stringify(wanted));
    return action;
}

/** Returns whether `requirements`, a `requirements.txt`, has a line that is neither blank nor a comment. */
export function listsPackages(requirements: string): boolean {
    return requirements.split(/\r?\n/).some(line => line.trim() !== '' && !line.trim().startsWith('#'));
}

/**
 * Returns whether `python`, started in `cwd` with `env`, can import the module `name`: the same lookup `python -m name`
 * does, the project's own folder first.
 */
export async function hasModule(python: string, name: string, cwd: string, env: Record<string, string>): Promise<boolean> {
    const script = `import importlib.util, sys; sys.exit(0 if importlib.util.find_spec(${JSON.stringify(name)}) else 1)`;
    return (await run(python, ['-c', script], cwd, env)).code === 0;
}

/** How many lines of a failed command's output its error carries: pip ends with what went wrong. The rest is in the channel. */
const LAST_LINES = 4;

/** Returns `text` without the control sequences a program writes for a terminal (colours, cursor moves). */
export function withoutControlSequences(text: string): string {
    // oxlint-disable-next-line no-control-regex
    return text.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '');
}

/** Rejects with `problem`, the end of the output and what `hint` adds to it, when `command` failed. */
async function check(command: Promise<{ code: number; text: string }>, problem: string, hint?: (text: string) => string | undefined): Promise<void> {
    const { code, text } = await command;
    if (code !== 0) {
        const lines = [`${problem} (exit ${code}).`, ...text.trim().split('\n').slice(-LAST_LINES), hint?.(text)];
        throw new Error(lines.filter(line => line !== undefined).join('\n'));
    }
}

/**
 * Runs `command` with `args` in `cwd`; resolves with its exit code and its output. With `onOutput`, the command and
 * what it prints are passed on as they come.
 */
function run(command: string, args: string[], cwd: string, env: Record<string, string>, onOutput?: (text: string) => void): Promise<{ code: number; text: string }> {
    return new Promise(resolve => {
        let text = '';
        onOutput?.(`> python ${args.join(' ')}\n`);
        // Not a terminal, whatever the environment the IDE was started from says (`FORCE_COLOR`).
        const plain = { ...env, NO_COLOR: '1', FORCE_COLOR: '' };
        const child = spawn(command, args, { cwd, env: plain, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
        const take = (chunk: Buffer): void => {
            const printed = withoutControlSequences(chunk.toString());
            text += printed;
            onOutput?.(printed);
        };
        child.stdout.on('data', take);
        child.stderr.on('data', take);
        child.on('error', e => resolve({ code: -1, text: `${text}\n${messageOf(e)}` }));
        child.on('close', code => resolve({ code: code ?? -1, text }));
    });
}
