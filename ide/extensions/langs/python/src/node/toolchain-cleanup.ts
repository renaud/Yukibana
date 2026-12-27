import { promises as fs } from 'fs';
import * as path from 'path';
import { WORK_PREFIX } from './toolchain-installer';

/**
 * The file in an installed release whose modification time says when an IDE last used the release. The release's
 * folder's own time is when it was installed, and a file's access time is not kept on every system.
 */
export const LAST_USED = '.yukibana-last-used';

/** How long a release that no IDE has used stays in the toolchains folder. */
export const UNUSED_AFTER = 30 * 24 * 60 * 60 * 1000;

/**
 * Says that the release installed in `dir` was used now. Never rejects: an IDE that cannot write there (a lab's shared,
 * read-only toolchains folder) still runs, and nothing is removed from such a folder either.
 */
export async function markUsed(dir: string): Promise<void> {
    try {
        await fs.writeFile(path.join(dir, LAST_USED), '');
    } catch {
        // The release stays; it is only the cleanup that may take it for unused sooner.
    }
}

/**
 * Removes from `toolchainsDir` the releases whose folder name matches `releases`, other than those named in `keep`,
 * that no IDE has used for {@link UNUSED_AFTER}: the ones earlier IDE versions installed. Several IDE versions may
 * share the folder (a lab machine, `YUKIBANA_TOOLCHAINS_DIR`), and each marks what it uses ({@link markUsed}), so only
 * what none of them has used for that long goes. A release without the mark is judged by its folder's time, when it
 * was installed.
 *
 * A release is first renamed to a work folder's name, then removed: Windows refuses to rename a folder a program still
 * runs from, so a release in use stays whole, and one that is renamed is gone for every IDE at once. What then cannot
 * be removed is taken away with the abandoned work folders, by a later install.
 *
 * Returns the names removed. Never rejects: what cannot be renamed is left for next time.
 */
export async function removeUnused(toolchainsDir: string, releases: RegExp, keep: ReadonlySet<string>, now: number = Date.now()): Promise<string[]> {
    const removed: string[] = [];
    for (const name of await fs.readdir(toolchainsDir).catch(() => [])) {
        if (!releases.test(name) || keep.has(name)) {
            continue;
        }
        const entry = path.join(toolchainsDir, name);
        const used = await lastUsed(entry);
        if (used !== undefined && now - used > UNUSED_AFTER) {
            const doomed = path.join(toolchainsDir, `${WORK_PREFIX}removed-${name}`);
            try {
                await fs.rename(entry, doomed);
            } catch {
                // In use, or not ours to rename: left for the next cleanup.
                continue;
            }
            removed.push(name);
            await fs.rm(doomed, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => undefined);
        }
    }
    return removed;
}

/** Returns when the release in `entry` was last used, in milliseconds, or undefined if it is no folder. */
async function lastUsed(entry: string): Promise<number | undefined> {
    const stat = await fs.stat(entry).catch(() => undefined);
    if (stat === undefined || !stat.isDirectory()) {
        return undefined;
    }
    const marked = await fs.stat(path.join(entry, LAST_USED)).catch(() => undefined);
    return Math.max(stat.mtimeMs, marked?.mtimeMs ?? 0);
}
