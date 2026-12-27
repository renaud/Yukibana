import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { LAST_USED, markUsed, removeUnused, UNUSED_AFTER } from './toolchain-cleanup';

const DAY = 24 * 60 * 60 * 1000;
const RELEASES = /^python-\d[^/\\]*$/;

let toolchainsDir: string;
beforeEach(async () => {
    toolchainsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yukibana-toolchains-'));
});
afterEach(async () => {
    await fs.rm(toolchainsDir, { recursive: true, force: true });
});

test('removes the releases no IDE has used for a month, and nothing else', async () => {
    for (const name of ['python-3.13.0+old', 'python-3.14.0+used', 'python-3.14.11+current', 'node-v24.0.0', 'python-tools']) {
        await fs.mkdir(path.join(toolchainsDir, name, 'bin'), { recursive: true });
    }
    await fs.writeFile(path.join(toolchainsDir, 'python-9.txt'), 'a file, not a release');
    // Another IDE used this one twenty days from now.
    const used = path.join(toolchainsDir, 'python-3.14.0+used');
    await markUsed(used);
    const later = new Date(Date.now() + 20 * DAY);
    await fs.utimes(path.join(used, LAST_USED), later, later);

    const soon = await removeUnused(toolchainsDir, RELEASES, new Set(['python-3.14.11+current']), Date.now() + UNUSED_AFTER - DAY);
    expect(soon).toEqual([]);
    const removed = await removeUnused(toolchainsDir, RELEASES, new Set(['python-3.14.11+current']), Date.now() + UNUSED_AFTER + DAY);
    expect(removed).toEqual(['python-3.13.0+old']);
    expect((await fs.readdir(toolchainsDir)).sort()).toEqual(['node-v24.0.0', 'python-3.14.0+used', 'python-3.14.11+current', 'python-9.txt', 'python-tools']);
});

test('never fails: a folder that is not there has nothing to mark or to remove', async () => {
    const missing = path.join(toolchainsDir, 'missing');
    await expect(markUsed(path.join(missing, 'python-1'))).resolves.toBeUndefined();
    await expect(removeUnused(missing, RELEASES, new Set())).resolves.toEqual([]);
});
