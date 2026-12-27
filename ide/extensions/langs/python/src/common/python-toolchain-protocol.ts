import type { RpcServer } from '@theia/core';

/** The RPC path the backend serves {@link PythonToolchainServer} at. */
export const pythonToolchainPath = '/services/yukibana/python-toolchain';
/** The key {@link PythonToolchainServer} is bound under: the service in the backend, an RPC proxy to it in the frontend. */
export const PythonToolchainServer = Symbol('PythonToolchainServer');

/** The Python a project runs with, as paths on the backend's machine, where its programs run. */
export interface PythonToolchain {
    /** The release: `3.14.11`. */
    readonly version: string;
    /** The `python` executable: the project's own `.venv` when it has one, else the one the IDE installed. */
    readonly python: string;
    /** What a program the IDE runs needs on top of the backend's environment, the `PATH` with that Python first included. */
    readonly env: Readonly<Record<string, string>>;
    /** Whether the project's packages were installed by this call, so that what reads them has to look again. */
    readonly packagesInstalled: boolean;
    /** Whether that Python can import pytest: Run Tests then starts it, else the standard library's unittest. */
    readonly pytest: boolean;
}

/** A step of {@link PythonToolchainServer.prepare} that takes long enough to tell the student about. */
export type PythonSetupStep = 'download' | 'unpack' | 'packages';

/** What the backend tells the frontend while it works. */
export interface PythonToolchainClient {
    /** `step` begins. The frontend says it in the student's language. */
    onProgress(step: PythonSetupStep): void;
    /** `text` was written by `venv` or pip. */
    onOutput(text: string): void;
}

/** Installs Python and a project's packages on the backend's machine. Installs are shared by every connection. */
export interface PythonToolchainServer extends RpcServer<PythonToolchainClient> {
    /**
     * Returns the Python the project at `rootUri` (a `file:` URI) runs with. The first time on a machine, Python is
     * downloaded, checked and unpacked (about 25 MB). A project with a `requirements.txt` gets its packages in a `.venv`
     * of its own, unless they were installed from the same file and the same Python already. A `.venv` the IDE did not
     * make is used as it is.
     *
     * Rejects with an error whose message is a sentence for the student; the next call tries again.
     */
    prepare(rootUri: string): Promise<PythonToolchain>;
}
