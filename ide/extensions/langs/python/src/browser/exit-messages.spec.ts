import { expect, test } from 'vitest';
import { isExitMessage } from './exit-messages';

const template = "Task '\n' has exited with code \n.";

test('recognizes the message about a task, with and without its folder', () => {
    expect(isExitMessage(template, 'Tests', "Task 'Tests' has exited with code 1.")).toBe(true);
    expect(isExitMessage(template, 'Tests', "Task 'Tests (my culture)' has exited with code 1.")).toBe(true);
});

test('leaves the messages about other tasks, and other messages', () => {
    expect(isExitMessage(template, 'Tests', "Task 'Tests of mine' has exited with code 1.")).toBe(false);
    expect(isExitMessage(template, 'Tests', "Task 'Run' has exited with code 1.")).toBe(false);
    expect(isExitMessage(template, 'Run', 'There is no main.py to run')).toBe(false);
});
