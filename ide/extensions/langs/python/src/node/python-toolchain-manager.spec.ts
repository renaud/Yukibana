import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { pythonDistribution } from '../common/python-distribution';
import { archiveOf, EXTERNALLY_MANAGED, protectFromPip, PYTHON_RELEASES } from './python-toolchain-manager';

let dir: string;
beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'yukibana-python-'));
});
afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
});

test('every platform has an archive the installer and the cleanup know', () => {
    for (const platform of ['darwin', 'linux', 'win32']) {
        for (const arch of ['x64', 'arm64']) {
            const distribution = pythonDistribution(platform, arch);
            expect(distribution).toBeDefined();
            const archive = archiveOf(distribution!);
            expect(archive).toMatchObject({ topFolder: 'python', executable: distribution!.python, sha256: distribution!.sha256 });
            expect(archive.name).toMatch(PYTHON_RELEASES);
        }
    }
    expect('python-tools').not.toMatch(PYTHON_RELEASES);
    expect('node-v24.0.0').not.toMatch(PYTHON_RELEASES);
});

test('the installed Python is marked as not for pip to install into, once, and never fails', async () => {
    const distribution = pythonDistribution('linux', 'x64')!;
    // No standard library folder (a read-only or damaged install): nothing happens.
    await expect(protectFromPip(dir, distribution)).resolves.toBeUndefined();
    const stdlib = path.join(dir, ...distribution.stdlib.split('/'));
    await fs.mkdir(stdlib, { recursive: true });
    await protectFromPip(dir, distribution);
    const marker = path.join(stdlib, EXTERNALLY_MANAGED);
    expect(await fs.readFile(marker, 'utf8')).toMatch(/^\[externally-managed\]\nError=.*\n .*requirements\.txt/);
    await fs.writeFile(marker, "the lab's own");
    await protectFromPip(dir, distribution);
    expect(await fs.readFile(marker, 'utf8')).toBe("the lab's own");
});
