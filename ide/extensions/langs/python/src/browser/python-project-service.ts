import { CommandRegistry, DisposableCollection, Emitter, ILogger, MessageService, nls, Progress, URI } from '@theia/core';
import { FrontendApplicationContribution, SaveReason } from '@theia/core/lib/browser';
import { inject, injectable, named } from '@theia/core/shared/inversify';
import { EditorManager } from '@theia/editor/lib/browser';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { TaskService } from '@theia/task/lib/browser/task-service';
import type { TaskInfo } from '@theia/task/lib/common/task-protocol';
import { WorkspaceConfigSource } from '@yukibana/ide-ext/lib/browser/config/workspace-config-source';
import { PYTHON_VERSION } from '../common/python-distribution';
import { PythonSetupStep, PythonToolchain, PythonToolchainServer } from '../common/python-toolchain-protocol';
import { MAIN, programToRun, pythonTask, testArguments } from './python-tasks';
import { PythonToolchainClientImpl } from './python-toolchain-client';

/** The language server's command that makes it look for Python and the packages again. */
const RESTART_LANGUAGE_SERVER = 'basedpyright.restartserver';

/** How long {@link PythonProjectService.stop} waits for a run it stopped to be forgotten by Theia, and how often it asks. */
const STOP_TIMEOUT = 5000;
const STOP_POLL = 50;

/**
 * A Python project, as the student works on it: when a workspace whose `yukibana.json` is of kind `python` opens,
 * Python is installed if it is not yet, then the project's packages, with a progress notification; a failure says why
 * and offers Retry. {@link run} and {@link test} do the same first, then start Python in a terminal.
 */
@injectable()
export class PythonProjectService implements FrontendApplicationContribution {
    protected readonly activeEmitter = new Emitter<void>();
    /** Fires whenever {@link active} may have changed. */
    readonly onDidChangeActive = this.activeEmitter.event;

    /** The root last acted on, so an edit to `yukibana.json` that changes no kind prepares nothing again. */
    protected project: string | undefined;
    /** The preparation under way, which calls made meanwhile share. */
    protected preparing: Promise<PythonToolchain> | undefined;
    /** Whether the language server was started before Python was there to be found. */
    protected languageServerIsStale = false;
    /** The last task being started, which the next start waits for. */
    protected launching: Promise<void> = Promise.resolve();

    constructor(
        @inject(WorkspaceConfigSource) protected readonly configSource: WorkspaceConfigSource,
        @inject(PythonToolchainServer) protected readonly server: PythonToolchainServer,
        @inject(PythonToolchainClientImpl) protected readonly client: PythonToolchainClientImpl,
        @inject(MessageService) protected readonly messages: MessageService,
        @inject(FileService) protected readonly files: FileService,
        @inject(TaskService) protected readonly tasks: TaskService,
        @inject(EditorManager) protected readonly editors: EditorManager,
        @inject(CommandRegistry) protected readonly commands: CommandRegistry,
        @inject(ILogger) @named('yukibana:python') protected readonly logger: ILogger,
    ) {}

    /**
     * The root of the open project when it is a Python one, else undefined. The kind is read from the project's file
     * as it is, not from the config the IDE applies: that one is the default while a teacher is authoring, and a
     * teacher runs the project too.
     */
    get root(): URI | undefined {
        const state = this.configSource.state;
        return state.status === 'loaded' && state.file.config.kind === 'python' ? state.root : undefined;
    }

    /** The labels of the tasks {@link run} and {@link test} start. */
    get taskLabels(): [run: string, test: string] {
        return [nls.localize('yukibana/python/runTask', 'Run'), nls.localize('yukibana/python/testTask', 'Tests')];
    }

    get active(): boolean {
        return this.root !== undefined;
    }

    onStart(): void {
        this.configSource.onDidChange(() => this.projectMayHaveChanged());
        void this.configSource.ready.then(() => this.projectMayHaveChanged());
    }

    protected projectMayHaveChanged(): void {
        const project = this.root?.toString();
        if (project === this.project) {
            return;
        }
        this.project = project;
        document.body.classList.toggle('yukibana-python-project', project !== undefined);
        this.activeEmitter.fire();
        if (project !== undefined) {
            void this.prepareWithRetry();
        }
    }

    /** Runs the project's `main.py`, or the active editor's Python file in a project without one, in a terminal. */
    async run(): Promise<void> {
        const root = this.root;
        if (root === undefined) {
            return;
        }
        const active = this.editors.currentEditor?.editor.uri;
        const program = programToRun(active === undefined ? undefined : root.relative(active)?.toString(), await this.files.exists(root.resolve(MAIN)));
        if (program === undefined) {
            await this.messages.error(nls.localize('yukibana/python/noProgram', 'This project has no {0}: open the Python file you want to run.', MAIN));
            return;
        }
        await this.start(this.taskLabels[0], () => [program], root);
    }

    /** Runs the project's tests in a terminal. */
    async test(): Promise<void> {
        const root = this.root;
        if (root !== undefined) {
            await this.start(this.taskLabels[1], toolchain => testArguments(toolchain.pytest), root);
        }
    }

    /**
     * Saves every editor and starts Python as the task `label`, with the arguments `args` returns for the project's
     * Python. A run of the same task that has not ended (a program that waits for `input()`, an endless loop) is
     * stopped first: Theia would ask what to do with it, and on Windows the packages of a program that still runs
     * cannot be replaced.
     */
    protected async start(label: string, args: (toolchain: PythonToolchain) => string[], root: URI): Promise<void> {
        for (const widget of this.editors.all) {
            await widget.saveable.save({ saveReason: SaveReason.Manual });
        }
        await this.stop(label, root);
        const toolchain = await this.prepareWithRetry();
        if (toolchain === undefined) {
            return;
        }
        // One at a time from here, and nothing in it waits for the student: two clicks would both find nothing running,
        // and Theia would ask about the second start.
        const launched = this.launching.then(async () => {
            await this.stop(label, root);
            await this.tasks.runTask(pythonTask(label, args(toolchain), toolchain, root.toString()));
        });
        this.launching = launched.catch(() => undefined);
        await launched;
    }

    /** Stops the runs of the task `label` in the project at `root`, and resolves once Theia has forgotten them. */
    protected async stop(label: string, root: URI): Promise<void> {
        const running = async (): Promise<TaskInfo[]> => (await this.tasks.getRunningTasks()).filter(task => task.config.label === label && task.config._scope === root.toString());
        for (const task of await running()) {
            await this.tasks.terminateTask(task);
        }
        // The process has ended; until Theia has also forgotten the task, starting it again would ask about it.
        for (let waited = 0; waited < STOP_TIMEOUT && (await running()).length > 0; waited += STOP_POLL) {
            await new Promise(resolve => setTimeout(resolve, STOP_POLL));
        }
    }

    /** {@link prepare}, telling the student when it fails, with a Retry that does it again. */
    protected async prepareWithRetry(): Promise<PythonToolchain | undefined> {
        try {
            return await this.prepare();
        } catch (e) {
            const retry = nls.localizeByDefault('Retry');
            const answer = await this.messages.error(e instanceof Error ? e.message : String(e), retry);
            return answer === retry ? this.prepareWithRetry() : undefined;
        }
    }

    protected prepare(): Promise<PythonToolchain> {
        if (this.preparing === undefined) {
            const preparing = this.doPrepare().finally(() => (this.preparing = undefined));
            this.preparing = preparing;
        }
        return this.preparing;
    }

    protected async doPrepare(): Promise<PythonToolchain> {
        const root = this.root;
        if (root === undefined) {
            throw new Error(nls.localize('yukibana/python/noProject', 'No Python project is open.'));
        }
        // The notification shows once something is installed, not for the check that finds everything up to date.
        let progress: Promise<Progress> | undefined;
        let printed = false;
        const listeners = new DisposableCollection(
            this.client.onDidProgress(step => {
                this.languageServerIsStale = true;
                progress ??= this.messages.showProgress({ text: nls.localize('yukibana/python/preparing', 'Preparing the Python project') });
                const message = this.messageOf(step);
                void progress.then(p => p.report({ message }));
            }),
            this.client.onDidOutput(() => (printed = true)),
        );
        try {
            const toolchain = await this.server.prepare(root.toString());
            await this.restartLanguageServer();
            return toolchain;
        } catch (e) {
            // The notification holds the end of what pip printed; the channel holds all of it.
            if (printed) {
                this.client.channel.show({ preserveFocus: true });
            }
            throw e;
        } finally {
            listeners.dispose();
            void progress?.then(p => p.cancel());
        }
    }

    /** Returns what the progress notification says while `step` goes on. */
    protected messageOf(step: PythonSetupStep): string {
        switch (step) {
            case 'download':
                return nls.localize('yukibana/python/downloading', 'Downloading Python {0}...', PYTHON_VERSION);
            case 'unpack':
                return nls.localize('yukibana/python/unpacking', 'Unpacking Python {0}...', PYTHON_VERSION);
            case 'packages':
                return nls.localize('yukibana/python/installingPackages', "Installing the project's packages...");
        }
    }

    /** Restarts the language server if Python or packages were installed since it started. */
    protected async restartLanguageServer(): Promise<void> {
        if (this.languageServerIsStale && this.commands.getCommand(RESTART_LANGUAGE_SERVER) !== undefined) {
            this.languageServerIsStale = false;
            await this.commands.executeCommand(RESTART_LANGUAGE_SERVER).catch(e => this.logger.warn('Could not restart the Python language server', e));
        }
    }
}
