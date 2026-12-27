import { TheiaApp, TheiaTextEditor } from '@theia/playwright';
import type { Locator } from '@playwright/test';
import * as path from 'path';
import { expect, test, Workspace } from '../src/fixtures';
import { saveActiveEditor, terminalText } from '../src/page-helpers';
import { PatchedTheiaApp } from '../src/theia-explorer-patch';

/** Longer than the download of Python, which the first project in a toolchains folder waits for. */
const INSTALL = 4 * 60 * 1000;

const button = (app: TheiaApp, name: 'run' | 'test'): Locator => app.page.locator(`#main-toolbar [data-id="yukibana.python.${name}.toolbar"] .codicon`);

/** The number of errors the status bar shows. */
const errors = (app: TheiaApp): Locator => app.page.locator('#status-bar-problem-marker-status > span').nth(1);

/** Opens a copy of `ide/e2e/<resources>`. */
async function open(launch: (ws: Workspace, app: typeof PatchedTheiaApp) => Promise<TheiaApp>, resources: string): Promise<TheiaApp> {
    return launch(new Workspace([path.resolve(__dirname, '..', resources)]), PatchedTheiaApp);
}

/** Waits until the terminal of the task `label` shows `text`. */
async function expectTerminal(app: TheiaApp, label: string, text: RegExp, timeout: number): Promise<void> {
    await expect.poll(() => terminalText(app.page, `Task: ${label}`), { timeout }).toMatch(text);
}

test.describe('Python extension', () => {
    let app: TheiaApp;

    test.beforeAll(async ({ launch }) => {
        app = await open(launch, 'resources-python');
    });

    test('should show its buttons, and not the one of Scala', async () => {
        await expect(button(app, 'run')).toBeVisible();
        await expect(button(app, 'test')).toBeVisible();
        await expect(app.page.locator('#main-toolbar [data-id="metals.run-current-file"]')).toBeHidden();
    });

    test('should install Python and run a program that reads what is typed', async () => {
        test.setTimeout(INSTALL + 60 * 1000);
        await app.openEditor('main.py', TheiaTextEditor);
        await button(app, 'run').click();
        await expectTerminal(app, 'Run', /The mean is 5\.0/, INSTALL);
        // The terminal has the focus: nothing is clicked before typing.
        await app.page.locator('.terminal-container textarea').first().focus();
        await app.page.keyboard.type('Zoé');
        await app.page.keyboard.press('Enter');
        // The Python that runs is the one the IDE installed, whatever the computer has: its folder is a release's.
        await expectTerminal(app, 'Run', /Hello Zoé from python-3\.\d+\.\d+\+\d{8}-/, 30 * 1000);
    });

    test('should start again a program that still waits, asking nothing, whatever file is edited', async () => {
        await app.openEditor('main.py', TheiaTextEditor);
        await button(app, 'run').click();
        await expectTerminal(app, 'Run', /Your name:\s*$/, 30 * 1000);
        // Run starts the project's main.py: grades.py only defines a function, and would print nothing.
        await app.openEditor('grades.py', TheiaTextEditor);
        await button(app, 'run').click();
        await app.page.waitForTimeout(2000);
        await expect(app.page.locator('.theia-notification-message', { hasText: 'already running' })).toHaveCount(0);
        await expectTerminal(app, 'Run', /The mean is 5\.0\s+Your name:\s*$/, 30 * 1000);
        await expect(app.page.locator('.theia-notification-message', { hasText: 'terminated by signal' })).toHaveCount(0);
    });

    test('should ask nothing when the button is clicked twice', async () => {
        await app.openEditor('main.py', TheiaTextEditor);
        await button(app, 'run').dblclick();
        await app.page.waitForTimeout(3000);
        await expect(app.page.locator('.theia-notification-message', { hasText: 'already running' })).toHaveCount(0);
        await expect(app.page.locator('.theia-notification-message', { hasText: 'terminated by signal' })).toHaveCount(0);
        await expectTerminal(app, 'Run', /The mean is 5\.0\s+Your name:\s*$/, 30 * 1000);
    });

    test('should run the tests', async () => {
        await button(app, 'test').click();
        await expectTerminal(app, 'Tests', /Ran 1 test[\s\S]*OK/, 60 * 1000);
    });

    test('should report an error as it is typed, and none once it is gone', async () => {
        test.setTimeout(3 * 60 * 1000);
        const editor = await app.openEditor('main.py', TheiaTextEditor);
        await editor.activate();
        await expect(errors(app)).toHaveText('0', { timeout: 60 * 1000 });
        await editor.addTextToNewLineAfterLineByLineNumber(6, 'wrong: int = "six"');
        await expect(errors(app)).toHaveText('1', { timeout: 60 * 1000 });
        await editor.deleteLineByLineNumber(7);
        await expect(errors(app)).toHaveText('0', { timeout: 60 * 1000 });
        await saveActiveEditor(app.page);
    });
});
