import { Emitter } from '@theia/core';
import { inject, injectable } from '@theia/core/shared/inversify';
import { OutputChannel, OutputChannelManager } from '@theia/output/lib/browser/output-channel';
import type { PythonSetupStep, PythonToolchainClient } from '../common/python-toolchain-protocol';

/** The frontend end of the toolchain service: pip's output in the Python output channel, and progress as an event. */
@injectable()
export class PythonToolchainClientImpl implements PythonToolchainClient {
    protected readonly progressEmitter = new Emitter<PythonSetupStep>();
    /** Fires with each step the backend begins. */
    readonly onDidProgress = this.progressEmitter.event;

    protected readonly outputEmitter = new Emitter<void>();
    /** Fires when the backend passed on something `venv` or pip printed, now in {@link channel}. */
    readonly onDidOutput = this.outputEmitter.event;

    constructor(@inject(OutputChannelManager) protected readonly outputs: OutputChannelManager) {}

    onProgress(step: PythonSetupStep): void {
        this.progressEmitter.fire(step);
    }

    onOutput(text: string): void {
        this.channel.append(text);
        this.outputEmitter.fire();
    }

    get channel(): OutputChannel {
        return this.outputs.getChannel('Python');
    }
}
