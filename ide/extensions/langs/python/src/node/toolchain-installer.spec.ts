import { execFileSync } from 'child_process';
import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { ABANDONED_AFTER, installToolchain, removeAbandonedWork, ToolchainArchive } from './toolchain-installer';

let scratch: string;
let toolchainsDir: string;
beforeEach(async () => {
    scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'yukibana-python-'));
    toolchainsDir = path.join(scratch, 'toolchains');
});
afterEach(async () => {
    await fs.rm(scratch, { recursive: true, force: true });
});

/** An archive laid out as python-build-standalone's, with only `bin/python3` in it, and what the installer is told of it. */
async function fakeRelease(): Promise<{ bytes: Uint8Array; archive: ToolchainArchive }> {
    const source = path.join(scratch, 'source');
    await fs.mkdir(path.join(source, 'python', 'bin'), { recursive: true });
    await fs.writeFile(path.join(source, 'python', 'bin', 'python3'), 'fake', { mode: 0o755 });
    execFileSync('tar', ['-czf', 'python.tar.gz', '-C', 'source', 'python'], { cwd: scratch });
    const bytes = new Uint8Array(await fs.readFile(path.join(scratch, 'python.tar.gz')));
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const url = 'https://example.invalid/python.tar.gz';
    return { bytes, archive: { label: 'Python 0.0.1', name: 'python-0.0.1', archive: 'python.tar.gz', url, sha256, topFolder: 'python', executable: 'bin/python3' } };
}

test('installs a release once, as a whole folder, and leaves nothing else behind', async () => {
    const { bytes, archive } = await fakeRelease();
    let downloads = 0;
    const steps: string[] = [];
    const options = { toolchainsDir, archive, download: async () => (downloads++, bytes) };
    const [a, b] = await Promise.all([installToolchain(options), installToolchain(options)]);
    expect(a).toBe(path.join(toolchainsDir, 'python-0.0.1'));
    expect(b).toBe(a);
    expect(await fs.readFile(path.join(a, 'bin', 'python3'), 'utf8')).toBe('fake');
    expect(await fs.readdir(toolchainsDir)).toEqual(['python-0.0.1']);
    const before = downloads;
    await installToolchain({ ...options, onProgress: step => steps.push(step) });
    expect(downloads).toBe(before);
    expect(steps).toEqual([]);
});

test('tells each step of an install, and replaces a damaged one', async () => {
    const { bytes, archive } = await fakeRelease();
    await fs.mkdir(path.join(toolchainsDir, 'python-0.0.1', 'lib'), { recursive: true });
    const steps: string[] = [];
    const dir = await installToolchain({ toolchainsDir, archive, download: async () => bytes, onProgress: step => steps.push(step) });
    expect(await fs.readdir(dir)).toEqual(['bin']);
    expect(steps).toEqual(['download', 'unpack']);
});

test('refuses an archive that is not the published one, and says where a download failed', async () => {
    const { bytes, archive } = await fakeRelease();
    const tampered = Uint8Array.from(bytes);
    tampered[tampered.length - 1]! ^= 1;
    await expect(installToolchain({ toolchainsDir, archive, download: async () => tampered })).rejects.toThrow(/The Python 0\.0\.1 download .* is not the published release/);
    const failing = installToolchain({ toolchainsDir, archive, download: () => Promise.reject(new Error('the server answered 404')) });
    await expect(failing).rejects.toThrow(`Python 0.0.1 could not be downloaded from ${archive.url}: the server answered 404`);
    expect(await fs.readdir(toolchainsDir)).toEqual([]);
});

test('removes the work folders an interrupted install left, once they are an hour old', async () => {
    const abandoned = path.join(toolchainsDir, '.install-abandoned');
    const running = path.join(toolchainsDir, '.install-running');
    const other = path.join(toolchainsDir, 'python-0.0.0');
    for (const folder of [abandoned, running, other]) {
        await fs.mkdir(folder, { recursive: true });
    }
    const long = new Date(Date.now() - ABANDONED_AFTER - 60_000);
    await fs.utimes(abandoned, long, long);
    await fs.utimes(other, long, long);
    await removeAbandonedWork(toolchainsDir);
    expect((await fs.readdir(toolchainsDir)).sort()).toEqual(['.install-running', 'python-0.0.0']);
});
