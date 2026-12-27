/** The CPython release the IDE installs for Python projects. */
export const PYTHON_VERSION = '3.14.11';

/**
 * The release of python-build-standalone (https://github.com/astral-sh/python-build-standalone) it is taken from: CPython
 * built to run from any folder, the builds `uv python install` installs. python.org has no such archive for macOS or
 * Linux.
 *
 * Moving to another release is a change to this file: both versions, and the six SHA-256 sums from that release's
 * `SHA256SUMS`. An archive is installed only if its bytes have the sum written here, so neither a mirror nor the network
 * decides what runs.
 */
export const PYTHON_BUILD = '20261210';

/** Where the archives are downloaded from unless told otherwise. */
export const PYTHON_MIRROR = 'https://github.com/astral-sh/python-build-standalone/releases/download';

/** Each archive of {@link PYTHON_VERSION}, by `<process.platform>-<process.arch>`: its target triple and its SHA-256. */
const ARCHIVES: Readonly<Record<string, readonly [triple: string, sha256: string]>> = {
    'darwin-arm64': ['aarch64-apple-darwin', '4c7cca8b18841a8eff308650f91a5655ec32671a09e8a15551f388aefc93f85e'],
    'darwin-x64': ['x86_64-apple-darwin', 'd1c2536b981cf825890ee90c5bcaedfd372fd459524c967d6527b9bb4622a9cd'],
    'linux-arm64': ['aarch64-unknown-linux-gnu', '88836ac078fa09dfc529bcf15bbd94956fb96000bd656cb1b5f78a01bffc1de2'],
    'linux-x64': ['x86_64-unknown-linux-gnu', 'bb027a7f0d408e7465158d1c3d43af78adc2316ea4479304888064fe5ed5cc0e'],
    'win32-arm64': ['aarch64-pc-windows-msvc', '3f64666893d9f1c2e88fe32d12ad06b4d204dbad8cfc96ba8f7623fcbb968fef'],
    'win32-x64': ['x86_64-pc-windows-msvc', '3417d506d44b26d94657ba101671a088590a6534197ce5e57e5c69f99cc60982'],
};

/** One archive of a Python release, and where its files are once it is unpacked. Paths use `/`. */
export interface PythonDistribution {
    /** The release: `3.14.11`. */
    readonly version: string;
    /** The folder it is installed as: `python-3.14.11+20261210-aarch64-apple-darwin`. */
    readonly name: string;
    /** The archive's file name, a `.tar.gz` on every platform. Its top folder is always `python`. */
    readonly archive: string;
    /** Where the archive is downloaded from. */
    readonly url: string;
    /** The SHA-256 of the archive, in lowercase hexadecimal. */
    readonly sha256: string;
    /** The folder holding the `python` command, relative to the installed folder. */
    readonly binDir: string;
    /** The `python` executable, relative to the installed folder. */
    readonly python: string;
    /** The folder holding the standard library, relative to the installed folder: `lib/python3.14`. */
    readonly stdlib: string;
}

/**
 * Returns the archive of {@link PYTHON_VERSION} for `platform` and `arch` (as Node.js's `process.platform` and
 * `process.arch` name them), from `mirror`; undefined on a platform there is no archive for.
 */
export function pythonDistribution(platform: string, arch: string, mirror: string = PYTHON_MIRROR): PythonDistribution | undefined {
    const entry = ARCHIVES[`${platform}-${arch}`];
    if (entry === undefined) {
        return undefined;
    }
    const [triple, sha256] = entry;
    const release = `${PYTHON_VERSION}+${PYTHON_BUILD}-${triple}`;
    const archive = `cpython-${release}-install_only_stripped.tar.gz`;
    const windows = platform === 'win32';
    return {
        version: PYTHON_VERSION,
        name: `python-${release}`,
        archive,
        url: `${mirror.replace(/\/+$/, '')}/${PYTHON_BUILD}/${encodeURIComponent(archive)}`,
        sha256,
        binDir: windows ? '.' : 'bin',
        python: windows ? 'python.exe' : 'bin/python3',
        stdlib: windows ? 'Lib' : `lib/python${PYTHON_VERSION.split('.').slice(0, 2).join('.')}`,
    };
}
