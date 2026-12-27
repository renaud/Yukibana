import { expect, type Page } from '@playwright/test';

/**
 * Returns the text of the terminals whose title contains `title`, from Theia's own terminal service.
 *
 * `TheiaTerminal.contents()` goes through the system clipboard: it needs a focused window, which an Electron run loses
 * as soon as somebody uses the computer, and it replaces what they copied.
 */
export function terminalText(page: Page, title: string): Promise<string> {
    return page.evaluate(wanted => {
        interface Buffer {
            length: number;
            getLine(index: number): { translateToString(trimRight: boolean): string } | undefined;
        }
        interface Terminals {
            all: { title: { label: string }; getTerminal(): { buffer: { active: Buffer } } }[];
        }
        interface Container {
            _bindingDictionary: { _map: Map<unknown, unknown> };
            get(id: unknown): unknown;
        }
        const { container } = (window as unknown as { theia: { container: Container } }).theia;
        const id = [...container._bindingDictionary._map.keys()].find(key => typeof key === 'symbol' && key.description === 'TerminalService');
        return (container.get(id) as Terminals).all
            .filter(terminal => terminal.title.label.includes(wanted))
            .map(terminal => {
                const buffer = terminal.getTerminal().buffer.active;
                return Array.from({ length: buffer.length }, (_, i) => buffer.getLine(i)?.translateToString(true) ?? '')
                    .join('\n')
                    .trimEnd();
            })
            .join('\n');
    }, title);
}

/**
 * Saves the active editor with the keyboard: `TheiaTextEditor.save()` opens the File menu, which is not in the page of the
 * Electron app on macOS. An app closed with unsaved changes asks about them, and the test that closes it waits for ever.
 */
export async function saveActiveEditor(page: Page): Promise<void> {
    await page.keyboard.press('ControlOrMeta+s');
    await expect(page.locator('#theia-main-content-panel .lm-TabBar-tab.theia-mod-dirty')).toHaveCount(0, { timeout: 10 * 1000 });
}

/**
 * Sets the user's preference `id` to `value`, through Theia's own preference service: the settings editor is opened
 * from the File menu, which is not in the page of the Electron app on macOS.
 */
export function setUserPreference(page: Page, id: string, value: boolean): Promise<void> {
    return page.evaluate(
        async ([name, wanted]) => {
            interface Preferences {
                set(preference: string, to: unknown, scope: number): Promise<void>;
            }
            interface Container {
                _bindingDictionary: { _map: Map<unknown, unknown> };
                get(key: unknown): unknown;
            }
            const { container } = (window as unknown as { theia: { container: Container } }).theia;
            const key = [...container._bindingDictionary._map.keys()].find(candidate => typeof candidate === 'symbol' && candidate.description === 'PreferenceService');
            // 1 is PreferenceScope.User.
            await (container.get(key) as Preferences).set(name, wanted, 1);
        },
        [id, value] as const,
    );
}
