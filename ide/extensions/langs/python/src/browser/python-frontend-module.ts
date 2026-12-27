import '../../src/browser/style/index.css';

import { CommandContribution } from '@theia/core';
import { FrontendApplicationContribution, RemoteConnectionProvider, ServiceConnectionProvider } from '@theia/core/lib/browser';
import { ContainerModule } from '@theia/core/shared/inversify';
import { ToolbarContribution } from '@theia/toolbar/lib/browser/toolbar-interfaces';
import { YukibanaMessageMiddlewareContribution } from '@yukibana/ide-ext/lib/browser/yukibana-message-service';
import { PythonToolchainServer, pythonToolchainPath } from '../common/python-toolchain-protocol';
import { PythonCommandContribution, PythonRunToolbarButton, PythonTestToolbarButton } from './python-commands';
import { PythonMessageMiddleware } from './python-message-middleware';
import { PythonProjectService } from './python-project-service';
import { PythonToolchainClientImpl } from './python-toolchain-client';

/** The Python extension's frontend: the project service, its commands and buttons, and the proxy to the backend. */
export default new ContainerModule(bind => {
    bind(PythonToolchainClientImpl).toSelf().inSingletonScope();
    bind(PythonToolchainServer)
        .toDynamicValue(ctx => {
            const provider = ctx.container.get<ServiceConnectionProvider>(RemoteConnectionProvider);
            return provider.createProxy<PythonToolchainServer>(pythonToolchainPath, ctx.container.get(PythonToolchainClientImpl));
        })
        .inSingletonScope();

    bind(PythonProjectService).toSelf().inSingletonScope();
    bind(FrontendApplicationContribution).toService(PythonProjectService);

    bind(PythonMessageMiddleware).toSelf().inSingletonScope();
    bind(YukibanaMessageMiddlewareContribution).toService(PythonMessageMiddleware);

    bind(PythonCommandContribution).toSelf().inSingletonScope();
    bind(CommandContribution).toService(PythonCommandContribution);

    bind(PythonRunToolbarButton).toSelf().inSingletonScope();
    bind(ToolbarContribution).toService(PythonRunToolbarButton);
    bind(PythonTestToolbarButton).toSelf().inSingletonScope();
    bind(ToolbarContribution).toService(PythonTestToolbarButton);
});
