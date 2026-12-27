import { TheiaApp, TheiaTextEditor } from '@theia/playwright';
import * as fs from 'fs';
import * as path from 'path';
import { expect, test, Workspace } from '../src/fixtures';
import { setUserPreference, terminalText } from '../src/page-helpers';
import { PatchedTheiaApp } from '../src/theia-explorer-patch';

/** Longer than the download of Python, which the first project in a toolchains folder waits for. */
const INSTALL = 4 * 60 * 1000;

test.describe('Python extension, for a teacher', () => {
    let app: TheiaApp;
    let workspace: Workspace;

    test.beforeAll(async ({ launch }) => {
        // The project of the other tests, with the teacher's file beside the student's.
        const resources = ['resources-python', 'resources-python-authoring'].map(name => path.resolve(__dirname, '..', name));
        workspace = new Workspace(resources);
        app = await launch(workspace, PatchedTheiaApp);
    });

    // The worker's other tests open students' projects with the same settings.
    test.afterAll(() => setUserPreference(app.page, 'yukibana.authoring.enable', false));

    test('should run the project while it is being authored', async () => {
        test.setTimeout(INSTALL + 60 * 1000);
        const run = app.page.locator('#main-toolbar [data-id="yukibana.python.run.toolbar"] .codicon');
        await expect(run).toBeVisible();
        await setUserPreference(app.page, 'yukibana.authoring.enable', true);
        // The mode is worked out again when the project's file changes, not when the preference does.
        fs.appendFileSync(path.join(workspace.path, 'yukibana.source.json'), '\n');
        await expect(app.page.locator('#status-bar-workspace-mode-status')).toHaveText('Authoring');
        await expect(run).toBeVisible();
        await app.openEditor('main.py', TheiaTextEditor);
        await run.click();
        await expect.poll(() => terminalText(app.page, 'Task: Run'), { timeout: INSTALL }).toMatch(/The mean is 5\.0/);
    });
});
