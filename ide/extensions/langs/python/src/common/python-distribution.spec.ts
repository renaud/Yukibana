import { expect, test } from 'vitest';
import { PYTHON_BUILD, PYTHON_VERSION, pythonDistribution } from './python-distribution';

test('names the archive, its address and its files on each platform', () => {
    const mac = pythonDistribution('darwin', 'arm64');
    expect(mac?.archive).toBe(`cpython-${PYTHON_VERSION}+${PYTHON_BUILD}-aarch64-apple-darwin-install_only_stripped.tar.gz`);
    expect(mac?.url).toBe(
        `https://github.com/astral-sh/python-build-standalone/releases/download/${PYTHON_BUILD}/cpython-${PYTHON_VERSION}%2B${PYTHON_BUILD}-aarch64-apple-darwin-install_only_stripped.tar.gz`,
    );
    expect(mac?.python).toBe('bin/python3');
    expect(mac?.stdlib).toMatch(/^lib\/python3\.\d+$/);
    const windows = pythonDistribution('win32', 'x64', 'https://mirror.example/');
    expect(windows?.url).toMatch(/^https:\/\/mirror\.example\/\d+\/cpython-.*x86_64-pc-windows-msvc/);
    expect(windows?.python).toBe('python.exe');
    expect(windows?.binDir).toBe('.');
    expect(windows?.stdlib).toBe('Lib');
});

test('has a different checksum for each of the six platforms, and nothing for others', () => {
    const sums = ['darwin', 'linux', 'win32'].flatMap(os => ['x64', 'arm64'].map(arch => pythonDistribution(os, arch)?.sha256));
    expect(new Set(sums).size).toBe(6);
    for (const sum of sums) {
        expect(sum).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(pythonDistribution('aix', 'ppc64')).toBeUndefined();
});
