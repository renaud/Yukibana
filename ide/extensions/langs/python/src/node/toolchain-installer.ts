import { spawn } from 'child_process';
import { createHash, randomBytes } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';

/** How {@link installToolchain} gets an archive's bytes: the backend's request service, which follows the proxy settings. */
export type Download = (url: string) => Promise<Uint8Array>;

/**
 * One archive of a toolchain's release, and what is in it. Nothing here is about Python: the Node.js of the closed
 * TypeScript pull request (#180) is described the same way, so this file and `toolchain-cleanup.ts` can move to a
 * package both extensions share when that one is taken up again.
 */
export interface ToolchainArchive {
    /** What messages call the release: `Python 3.14.11`. */
    readonly label: string;
    /** The folder it is installed as, in the toolchains folder: `python-3.14.11+20261210-aarch64-apple-darwin`. */
    readonly name: string;
    /** The archive's file name, a `.tar.gz`. */
    readonly archive: string;
    /** Where the archive is downloaded from. */
    readonly url: string;
    /** The SHA-256 of the archive, in lowercase hexadecimal. */
    readonly sha256: string;
    /** The archive's one top folder, which becomes the installed folder. */
    readonly topFolder: string;
    /** A file every whole install has, `/`-separated, relative to the installed folder: the executable. */
    readonly executable: string;
}

/** Where {@link installToolchain} puts a release, and how it gets one. */
export interface ToolchainInstallOptions {
    /** The folder every installed release is a folder of, created if missing. */
    readonly toolchainsDir: string;
    readonly archive: ToolchainArchive;
    readonly download: Download;
    /** Told each step as it begins. */
    readonly onProgress?: (step: 'download' | 'unpack') => void;
}

/** Returns `relative`, a `/`-separated path of a release, under `root`. */
export function under(root: string, relative: string): string {
    return path.join(root, ...relative.split('/'));
}

/**
 * Returns the folder `options.archive` is installed in, under `options.toolchainsDir`, installing it first if it is not
 * there: the archive is downloaded, refused unless its SHA-256 is the one written in the source, unpacked into a fresh
 * folder beside the install and moved into place in one rename, so a folder of the release's name is always a whole
 * release. Two windows installing the same release at once is fine: whichever rename comes second keeps the first's.
 * A folder of the release's name without its executable, what is left of an install deleted halfway, is replaced.
 *
 * Rejects, saying why in a sentence, when the download fails, the sum differs or the archive does not unpack; nothing
 * is left behind but the toolchains folder.
 */
export async function installToolchain(options: ToolchainInstallOptions): Promise<string> {
    const { toolchainsDir, archive, download, onProgress } = options;
    const { label, url } = archive;
    const target = path.join(toolchainsDir, archive.name);
    if (await isFile(under(target, archive.executable))) {
        return target;
    }
    await fs.mkdir(toolchainsDir, { recursive: true });
    await removeAbandonedWork(toolchainsDir);
    onProgress?.('download');
    let bytes: Uint8Array;
    try {
        bytes = await download(url);
    } catch (e) {
        throw new Error(`${label} could not be downloaded from ${url}: ${messageOf(e)}`);
    }
    const sum = createHash('sha256').update(bytes).digest('hex');
    if (sum !== archive.sha256) {
        throw new Error(`The ${label} download from ${url} is not the published release (its SHA-256 is ${sum}), so it was not installed.`);
    }
    const work = path.join(toolchainsDir, `${WORK_PREFIX}${randomBytes(6).toString('hex')}`);
    try {
        await fs.mkdir(work);
        const file = path.join(work, archive.archive);
        await fs.writeFile(file, bytes);
        onProgress?.('unpack');
        await systemTar(archive.archive, work, label);
        const release = path.join(work, archive.topFolder);
        if (!(await isFile(under(release, archive.executable)))) {
            throw new Error(`The ${label} archive has no ${archive.topFolder}/${archive.executable}.`);
        }
        await moveIntoPlace(release, target, under(target, archive.executable));
    } finally {
        // Best effort: on Windows a virus scanner may still read the archive. What stays is removed by a later install
        // ({@link removeAbandonedWork}), and a release that is in place is installed whatever happens here.
        await fs.rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => undefined);
    }
    return target;
}

/** What the name of an install's work folder begins with, and of a release on its way out ({@link removeUnused}). */
export const WORK_PREFIX = '.install-';

/** How old a work folder is before another install takes it for abandoned (by a crash, or a closed IDE). */
export const ABANDONED_AFTER = 60 * 60 * 1000;

/** Removes the work folders in `toolchainsDir` that are older than {@link ABANDONED_AFTER}: each holds a whole release. */
export async function removeAbandonedWork(toolchainsDir: string, now: number = Date.now()): Promise<void> {
    for (const name of await fs.readdir(toolchainsDir).catch(() => [])) {
        if (name.startsWith(WORK_PREFIX)) {
            const work = path.join(toolchainsDir, name);
            const stat = await fs.stat(work).catch(() => undefined);
            if (stat !== undefined && now - stat.mtimeMs > ABANDONED_AFTER) {
                await fs.rm(work, { recursive: true, force: true }).catch(() => undefined);
            }
        }
    }
}

/** The errors a rename into place may fail with for a while, or until what is in the way is removed. */
const RETRIED = new Set(['ENOTEMPTY', 'EEXIST', 'EPERM', 'EACCES', 'EBUSY']);

/** How many times the rename into place is tried: with the waits in between, for about 20 seconds. */
const RENAME_ATTEMPTS = 25;

/**
 * Renames the unpacked `release` to `target`, unless `executable`, the one under `target`, is already there: another
 * install got there first. What is at `target` without it is a damaged install, removed so the rename can go on. On
 * Windows a rename fails while a virus scanner reads the thousands of new files, so it is tried again for a while.
 */
async function moveIntoPlace(release: string, target: string, executable: string): Promise<void> {
    for (let attempt = 1; ; attempt++) {
        try {
            await fs.rename(release, target);
            return;
        } catch (e) {
            if (await isFile(executable)) {
                return;
            }
            if (attempt === RENAME_ATTEMPTS || !RETRIED.has(codeOf(e))) {
                throw e;
            }
            await fs.rm(target, { recursive: true, force: true }).catch(() => undefined);
            await new Promise(resolve => setTimeout(resolve, Math.min(100 * attempt, 1000)));
        }
    }
}

/**
 * Unpacks `archive`, a file of the folder `folder`, into that folder with the system's `tar`: on Windows (10 and later)
 * the one in System32 by its full path, since a `tar` earlier on the `PATH` (Git's, say) takes the `C:` of a path for a
 * host name. `tar` is started in the folder and given the file's name only, so no path goes through its command line:
 * a home folder may have characters the Windows code page lacks.
 */
function systemTar(archive: string, folder: string, label: string): Promise<void> {
    const tar = process.platform === 'win32' ? path.join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
    return new Promise((resolve, reject) => {
        const child = spawn(tar, ['-xzf', archive], { cwd: folder, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
        let stderr = '';
        child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
        child.on('error', e => reject(new Error(`tar could not be started to unpack ${label}: ${e.message}`)));
        child.on('close', code => (code === 0 ? resolve() : reject(new Error(`tar could not unpack ${label} (exit ${code}): ${stderr.trim()}`))));
    });
}

/** Returns the `code` of a Node.js system error (`ENOENT`, ...), or `''`. */
function codeOf(e: unknown): string {
    const code: unknown = e instanceof Error ? Reflect.get(e, 'code') : undefined;
    return typeof code === 'string' ? code : '';
}

/** Returns whether `file` is a regular file (or a link to one). */
export async function isFile(file: string): Promise<boolean> {
    try {
        return (await fs.stat(file)).isFile();
    } catch {
        return false;
    }
}

/** Returns what `e` says, for a sentence. */
export function messageOf(e: unknown): string {
    return e instanceof Error ? e.message : String(e);
}
