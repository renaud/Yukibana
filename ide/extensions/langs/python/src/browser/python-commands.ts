import { Command, CommandContribution, CommandRegistry } from '@theia/core';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { AbstractToolbarContribution } from '@theia/toolbar/lib/browser/abstract-toolbar-contribution';
import { PythonProjectService } from './python-project-service';

export namespace PythonCommands {
    export const RUN = Command.toLocalizedCommand(
        { id: 'yukibana.python.run', category: 'Yukibana', label: 'Run Python File', iconClass: 'codicon codicon-play' },
        'yukibana/python/run',
    );
    export const TEST = Command.toLocalizedCommand(
        { id: 'yukibana.python.test', category: 'Yukibana', label: 'Run Python Tests', iconClass: 'codicon codicon-beaker' },
        'yukibana/python/test',
    );
}

/** Run and Run Tests, enabled while the open project is a Python one. */
@injectable()
export class PythonCommandContribution implements CommandContribution {
    constructor(@inject(PythonProjectService) protected readonly project: PythonProjectService) {}

    registerCommands(commands: CommandRegistry): void {
        const active = (): boolean => this.project.active;
        commands.registerCommand(PythonCommands.RUN, { execute: () => this.project.run(), isEnabled: active, isVisible: active });
        commands.registerCommand(PythonCommands.TEST, { execute: () => this.project.test(), isEnabled: active, isVisible: active });
    }
}

/** A button of the main toolbar that is there only in a Python project. Its empty slot is hidden by the stylesheet. */
@injectable()
abstract class PythonToolbarButton extends AbstractToolbarContribution {
    @inject(PythonProjectService) protected readonly project: PythonProjectService;

    protected abstract readonly command: Command;

    @postConstruct()
    protected init(): void {
        this.project.onDidChangeActive(() => this.didChangeEmitter.fire());
    }

    render(): React.ReactNode {
        if (!this.project.active) {
            return React.createElement('span', { className: 'yukibana-toolbar-empty' });
        }
        return React.createElement('div', {
            className: `${this.command.iconClass ?? ''} action-label enabled`,
            title: this.command.label,
            onClick: () => this.commandService.executeCommand(this.command.id),
        });
    }
}

/** The toolbar's Run button, `yukibana.python.run.toolbar` in the toolbar's defaults. */
@injectable()
export class PythonRunToolbarButton extends PythonToolbarButton {
    readonly id = 'yukibana.python.run.toolbar';
    protected readonly command = PythonCommands.RUN;
}

/** The toolbar's Run Tests button, `yukibana.python.test.toolbar` in the toolbar's defaults. */
@injectable()
export class PythonTestToolbarButton extends PythonToolbarButton {
    readonly id = 'yukibana.python.test.toolbar';
    protected readonly command = PythonCommands.TEST;
}
