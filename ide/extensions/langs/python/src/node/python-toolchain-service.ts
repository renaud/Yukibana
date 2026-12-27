import { FileUri } from '@theia/core/lib/common/file-uri';
import { inject, injectable } from '@theia/core/shared/inversify';
import { PythonToolchain, PythonToolchainClient, PythonToolchainServer } from '../common/python-toolchain-protocol';
import { PythonToolchainManager } from './python-toolchain-manager';

/** {@link PythonToolchainServer} for one connection: the work is the shared {@link PythonToolchainManager}'s. */
@injectable()
export class PythonToolchainServerImpl implements PythonToolchainServer {
    protected client: PythonToolchainClient | undefined;

    constructor(@inject(PythonToolchainManager) protected readonly manager: PythonToolchainManager) {}

    setClient(client: PythonToolchainClient | undefined): void {
        this.client = client;
    }

    getClient(): PythonToolchainClient | undefined {
        return this.client;
    }

    dispose(): void {
        this.client = undefined;
    }

    prepare(rootUri: string): Promise<PythonToolchain> {
        return this.manager.prepare(FileUri.fsPath(rootUri), {
            onProgress: step => this.client?.onProgress(step),
            onOutput: text => this.client?.onOutput(text),
        });
    }
}
