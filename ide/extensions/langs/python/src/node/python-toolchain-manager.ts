import { EnvVariablesServer } from '@theia/core/lib/common/env-variables';
import { FileUri } from '@theia/core/lib/common/file-uri';
import { BackendApplicationContribution } from '@theia/core/lib/node';
import { RequestContext, RequestService } from '@theia/core/shared/@theia/request';
import { inject, injectable } from '@theia/core/shared/inversify';
import { promises as fs } from 'fs';
import * as path from 'path';
import { PythonDistribution, pythonDistribution } from '../common/python-distribution';
import type { PythonSetupStep, PythonToolchain } from '../common/python-toolchain-protocol';
import { pythonEnv, putFirstOnPath } from './python-env';
import { hasModule, installPackages, VENV, venvPython } from './python-packages';
import { markUsed, removeUnused } from './toolchain-cleanup';
import { installToolchain, isFile, ToolchainArchive, under } from './toolchain-installer';

/** Who is told how a {@link PythonToolchainManager.prepare} goes. */
export interface Listener {
    onProgress(step: PythonSetupStep): void;
    onOutput(text: string): void;
}

/** The folders of the toolchains folder that are releases of Python: what the cleanup may remove once unused. */
export const PYTHON_RELEASES = /^python-\d[^/\\]*$/;

/**
 * The file that tells pip a Python is not its to install into (PEP 668), and what it then says. The Python the IDE
 * installs is shared by every project and was checked against a published sum: `pip install` typed in a terminal would
 * change it for all of them, and a project with a `.venv` would not see the package anyway. pip in a `.venv` is not
 * concerned.
 */
export const EXTERNALLY_MANAGED = 'EXTERNALLY-MANAGED';
const EXTERNALLY_MANAGED_TEXT = `[externally-managed]
Error=This Python belongs to Yukibana and is shared by every project.
 To use a package in a project, list it in the project's requirements.txt:
 Yukibana installs it into the project's .venv folder.
`;

/**
 * Marks the Python installed in `dir` as not pip's to install into. Never rejects: a toolchains folder the IDE cannot
 * write to (a lab's shared one) stays as whoever installed it left it.
 */
export async function protectFromPip(dir: string, distribution: PythonDistribution): Promise<void> {
    try {
        await fs.writeFile(path.join(under(dir, distribution.stdlib), EXTERNALLY_MANAGED), EXTERNALLY_MANAGED_TEXT, { flag: 'wx' });
    } catch {
        // Already there, or not writable.
    }
}

/** Returns `distribution` as the installer wants it. Every archive of python-build-standalone has the top folder `python`. */
export function archiveOf(distribution: PythonDistribution): ToolchainArchive {
    const { name, archive, url, sha256, python } = distribution;
    return { label: `Python ${distribution.version}`, name, archive, url, sha256, topFolder: 'python', executable: python };
}

/**
 * What every connection shares: the one Python install, in `~/.yukibana/toolchains` (or `YUKIBANA_TOOLCHAINS_DIR`: a
 * lab's machines installed once for every account, a CI cache), and the installs of each project's packages, one at a
 * time per project.
 *
 * At the backend's start it puts the folder Python is (or will be) installed in first on the `PATH`, which the plugins
 * and the terminals inherit: the language server looks for `python` there, so nobody has to select an interpreter.
 */
@injectable()
export class PythonToolchainManager implements BackendApplicationContribution {
    /** The install of Python, once begun; forgotten when it fails, so the next call tries again. */
    protected installing: Promise<string> | undefined;
    /** The preparation running for each project root, which the next one waits for. */
    protected readonly preparing = new Map<string, Promise<unknown>>();
    /** Whether each project's Python can import pytest, as last looked up, by {@link pytestKey}. */
    protected readonly pytest = new Map<string, boolean>();

    constructor(
        @inject(RequestService) protected readonly requests: RequestService,
        @inject(EnvVariablesServer) protected readonly envVariables: EnvVariablesServer,
    ) {}

    async initialize(): Promise<void> {
        const distribution = this.distribution();
        if (distribution !== undefined) {
            putFirstOnPath(process.env, under(path.join(await this.toolchainsDir(), distribution.name), distribution.binDir));
        }
    }

    /** Returns the Python that the project at `root` runs with, installing what is missing. */
    prepare(root: string, listener: Listener): Promise<PythonToolchain> {
        const previous = this.preparing.get(root) ?? Promise.resolve();
        const next = previous.catch(() => undefined).then(() => this.doPrepare(root, listener));
        this.preparing.set(root, next);
        const forget = (): void => {
            if (this.preparing.get(root) === next) {
                this.preparing.delete(root);
            }
        };
        next.then(forget, forget);
        return next;
    }

    protected async doPrepare(root: string, listener: Listener): Promise<PythonToolchain> {
        const distribution = this.distribution();
        if (distribution === undefined) {
            throw new Error(`There is no Python for this system (${process.platform}, ${process.arch}), so Python projects cannot run here.`);
        }
        let dir = await this.ensurePython(distribution, listener);
        if (!(await isFile(under(dir, distribution.python)))) {
            // Removed since this backend installed it (by hand, or by a cleanup of the folder it is in): once more.
            this.installing = undefined;
            dir = await this.ensurePython(distribution, listener);
        }
        const installed = { python: under(dir, distribution.python), env: pythonEnv(under(dir, distribution.binDir), undefined) };
        const action = await installPackages({
            root,
            python: installed.python,
            release: distribution.name,
            env: { ...definedOf(process.env), ...installed.env },
            onProgress: () => listener.onProgress('packages'),
            onOutput: text => listener.onOutput(text),
        });
        const venv = path.join(root, VENV);
        const own = venvPython(venv);
        const { python, env } = action === 'none' ? installed : { python: own.python, env: pythonEnv(own.binDir, venv) };
        const packagesInstalled = action === 'install' || action === 'create' || action === 'recreate';
        // A `.venv` the IDE does not install into changes without the IDE knowing: it is asked every time.
        const key = pytestKey(root, python);
        if (packagesInstalled || action === 'kept') {
            this.pytest.delete(key);
        }
        let pytest = this.pytest.get(key);
        if (pytest === undefined) {
            pytest = await hasModule(python, 'pytest', root, { ...definedOf(process.env), ...env });
            this.pytest.set(key, pytest);
        }
        return { version: distribution.version, python, env, packagesInstalled, pytest };
    }

    protected ensurePython(distribution: PythonDistribution, listener: Listener): Promise<string> {
        if (this.installing === undefined) {
            const installing = this.install(distribution, listener);
            this.installing = installing;
            installing.catch(() => {
                if (this.installing === installing) {
                    this.installing = undefined;
                }
            });
        }
        return this.installing;
    }

    /** Installs `distribution` unless it is there, marks it as used, and removes the releases no IDE uses any more. */
    protected async install(distribution: PythonDistribution, listener: Listener): Promise<string> {
        const toolchainsDir = await this.toolchainsDir();
        const dir = await installToolchain({
            toolchainsDir,
            archive: archiveOf(distribution),
            download: url => this.download(url),
            onProgress: step => listener.onProgress(step),
        });
        await protectFromPip(dir, distribution);
        await markUsed(dir);
        // In the background, as nothing waits on it.
        void removeUnused(toolchainsDir, PYTHON_RELEASES, new Set([distribution.name]));
        return dir;
    }

    protected distribution(): PythonDistribution | undefined {
        return pythonDistribution(process.platform, process.arch);
    }

    protected async toolchainsDir(): Promise<string> {
        const configured = process.env['YUKIBANA_TOOLCHAINS_DIR'];
        return configured !== undefined && configured !== '' ? configured : path.join(FileUri.fsPath(await this.envVariables.getConfigDirUri()), 'toolchains');
    }

    /** Returns the bytes at `url`, through the request service, which follows the IDE's and the system's proxy settings. */
    protected async download(url: string): Promise<Uint8Array> {
        const context = RequestContext.decompress(await this.requests.request({ url, followRedirects: 5, timeout: 10 * 60_000 }));
        if (!RequestContext.isSuccess(context)) {
            throw new Error(`the server answered ${context.res.statusCode ?? 'nothing'}`);
        }
        const buffer = context.buffer;
        return typeof buffer === 'string' ? new TextEncoder().encode(buffer) : buffer;
    }
}

/** Returns what the lookup of pytest is remembered under: Python looks in the project's own folder before its packages. */
function pytestKey(root: string, python: string): string {
    return `${root}\n${python}`;
}

/** Returns the variables of `env` that have a value. */
function definedOf(env: NodeJS.ProcessEnv): Record<string, string> {
    return Object.fromEntries(Object.entries(env).filter((entry): entry is [string, string] => entry[1] !== undefined));
}
