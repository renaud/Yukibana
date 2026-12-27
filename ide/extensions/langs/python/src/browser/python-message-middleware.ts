import { MessageType, nls } from '@theia/core';
import { inject, injectable } from '@theia/core/shared/inversify';
import { YukibanaMessageMiddlewareContribution } from '@yukibana/ide-ext/lib/browser/yukibana-message-service';
import { isExitMessage } from './exit-messages';
import { PythonProjectService } from './python-project-service';

/**
 * Hides what Theia says when Run or Run Tests ends with an error or is stopped by the next run: the terminal shows the
 * traceback or the failed test, and the notification would cover it.
 */
@injectable()
export class PythonMessageMiddleware implements YukibanaMessageMiddlewareContribution {
    readonly PRIORITY: number = 0;

    constructor(@inject(PythonProjectService) protected readonly project: PythonProjectService) {}

    shouldIgnoreMessage(type: MessageType, text: string): boolean {
        if (!this.project.active || (type !== MessageType.Error && type !== MessageType.Info)) {
            return false;
        }
        const templates = [
            nls.localize('theia/task/taskExitedWithCode', "Task '{0}' has exited with code {1}.", '\n', '\n'),
            nls.localize('theia/task/taskTerminatedBySignal', "Task '{0}' was terminated by signal {1}.", '\n', '\n'),
        ];
        return templates.some(template => this.project.taskLabels.some(label => isExitMessage(template, label, text)));
    }

    shouldAutoAction(): undefined {
        return undefined;
    }
}
