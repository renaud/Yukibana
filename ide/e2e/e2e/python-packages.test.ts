import { TheiaApp, TheiaTextEditor } from '@theia/playwright';
import type { Locator } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { expect, test, Workspace } from '../src/fixtures';
import { saveActiveEditor, terminalText } from '../src/page-helpers';
import { PatchedTheiaApp } from '../src/theia-explorer-patch';

/** Longer than the download of Python and of the packages. */
const INSTALL = 4 * 60 * 1000;

// A project with a `requirements.txt`: its packages come from PyPI, so this needs the network.
test.describe('Python packages', () => {
    let app: TheiaApp;
    let project: string;

    const runTests = (): Promise<void> => app.page.locator('#main-toolbar [data-id="yukibana.python.test.toolbar"] .codicon').click();
    const tests = (): Promise<string> => terminalText(app.page, 'Task: Tests');
    const node = (name: string): Locator => app.page.locator('.theia-FileStatNode', { hasText: name });
    /** What the IDE wrote in the `.venv` about the packages it installed. */
    const stamp = (): { python: string; release: string; requirements: string } => JSON.parse(fs.readFileSync(path.join(project, '.venv', '.yukibana-install'), 'utf8'));

    test.beforeAll(async ({ launch }) => {
        const workspace = new Workspace([path.resolve(__dirname, '..', 'resources-python-packages')]);
        app = await launch(workspace, PatchedTheiaApp);
        project = workspace.path;
    });

    test('should install the packages, for the programs and for the editor', async () => {
        test.setTimeout(INSTALL + 2 * 60 * 1000);
        await runTests();
        await expect.poll(tests, { timeout: INSTALL }).toMatch(/pytest-9\.0\.2[\s\S]*1 passed/);
        expect(stamp().release).toMatch(/^python-3\.\d+\.\d+\+\d{8}-/);
        // The language server finds pytest in the project's .venv.
        // An error typed on purpose shows that it is running, and is the only one: `import pytest` is not reported.
        const editor = await app.openEditor('tests/test_packages.py', TheiaTextEditor);
        await editor.addTextToNewLineAfterLineByLineNumber(2, 'wrong: int = "six"');
        const errors = app.page.locator('#status-bar-problem-marker-status > span').nth(1);
        await expect(errors).not.toHaveText('0', { timeout: 60 * 1000 });
        await app.page.waitForTimeout(3000);
        await expect(errors).toHaveText('1');
        await editor.deleteLineByLineNumber(3);
        await saveActiveEditor(app.page);
    });

    test('should keep what Python installs and leaves out of the Files view', async () => {
        await expect(node('requirements.txt')).toBeVisible();
        expect(fs.existsSync(path.join(project, '.venv', 'pyvenv.cfg'))).toBe(true);
        expect(fs.existsSync(path.join(project, '.pytest_cache'))).toBe(true);
        await expect(node('.venv')).toHaveCount(0);
        await expect(node('.pytest_cache')).toHaveCount(0);
        await expect(node('__pycache__')).toHaveCount(0);
    });

    test('should say why packages could not be installed, and install into the same .venv on Retry', async () => {
        test.setTimeout(INSTALL);
        const requirements = path.join(project, 'requirements.txt');
        const kept = path.join(project, '.venv', 'kept');
        const before = stamp();
        fs.writeFileSync(kept, '');
        fs.writeFileSync(requirements, 'pytest==9.0.2\nyukibana-no-such-package==0.0.0\n');
        await runTests();
        // The notification as it pops up: the notification center holds it too, hidden.
        const failure = app.page.locator('.theia-notification-list-item:visible', { hasText: "pip could not install the project's packages" });
        await expect(failure).toBeVisible({ timeout: 2 * 60 * 1000 });
        // It ends with what pip found wrong, in plain text: no colour codes, whatever the environment asks for.
        await expect(failure).toContainText('No matching distribution found for yukibana-no-such-package==0.0.0');
        const text = await failure.innerText();
        expect(text.includes('\u001b') || /\[\d+m/.test(text)).toBe(false);
        // All of what pip said is in the Python output channel, which the failure opens.
        await expect(app.page.locator('#outputView')).toBeVisible();
        expect(stamp()).toEqual(before);

        fs.writeFileSync(requirements, 'pytest==9.0.2\n# for the tests\n');
        // One more test, so that what the terminal shows next is this run's and not the one before.
        fs.writeFileSync(path.join(project, 'tests', 'test_more.py'), 'def test_more():\n    assert True\n');
        await failure.locator('button', { hasText: 'Retry' }).click();
        await expect.poll(tests, { timeout: 2 * 60 * 1000 }).toMatch(/2 passed/);
        expect(stamp()).toEqual({ ...before, requirements: expect.not.stringMatching(before.requirements) });
        expect(fs.existsSync(kept)).toBe(true);
    });
});
