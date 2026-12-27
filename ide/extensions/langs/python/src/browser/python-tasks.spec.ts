import { expect, test } from 'vitest';
import { programToRun, pythonTask, testArguments } from './python-tasks';

test("Run starts the project's main.py, and the active Python file in a project without one", () => {
    expect(programToRun('growth.py', true)).toBe('main.py');
    expect(programToRun('ASSIGNMENT.md', true)).toBe('main.py');
    expect(programToRun(undefined, true)).toBe('main.py');
    expect(programToRun('exercises/loops.py', false)).toBe('exercises/loops.py');
    expect(programToRun('ASSIGNMENT.md', false)).toBeUndefined();
    expect(programToRun(undefined, false)).toBeUndefined();
});

test("Run Tests uses pytest only when the project's Python has it", () => {
    expect(testArguments(true)).toEqual(['-m', 'pytest']);
    expect(testArguments(false)).toEqual(['-m', 'unittest', 'discover', '-v']);
});

test('a task starts Python itself, without a shell, with its environment', () => {
    const toolchain = { version: '3.14.11', python: '/tools/python 3/bin/python3', env: { PATH: '/tools' }, packagesInstalled: false, pytest: false };
    const task = pythonTask('Run', ['my file.py'], toolchain, 'file:///project');
    expect(task).toMatchObject({ type: 'process', command: '/tools/python 3/bin/python3', args: ['my file.py'], options: { env: { PATH: '/tools' } } });
});
