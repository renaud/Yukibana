import { ConnectionHandler, RpcConnectionHandler } from '@theia/core';
import { BackendApplicationContribution } from '@theia/core/lib/node';
import { ContainerModule } from '@theia/core/shared/inversify';
import { PythonToolchainClient, pythonToolchainPath } from '../common/python-toolchain-protocol';
import { PythonToolchainManager } from './python-toolchain-manager';
import { PythonToolchainServerImpl } from './python-toolchain-service';

/** The Python extension's backend: the shared {@link PythonToolchainManager}, and a server per connection. */
export default new ContainerModule(bind => {
    bind(PythonToolchainManager).toSelf().inSingletonScope();
    bind(BackendApplicationContribution).toService(PythonToolchainManager);
    bind(PythonToolchainServerImpl).toSelf().inTransientScope();
    bind(ConnectionHandler)
        .toDynamicValue(
            ctx =>
                new RpcConnectionHandler<PythonToolchainClient>(pythonToolchainPath, client => {
                    const server = ctx.container.get(PythonToolchainServerImpl);
                    server.setClient(client);
                    client.onDidCloseConnection(() => server.dispose());
                    return server;
                }),
        )
        .inSingletonScope();
});
