/**
 * Returns `true` iff `text` is `template` said of the task `label`, whatever else it says. `template` holds a newline
 * where the task's name goes and one where the exit code or the signal does; Theia writes the name as `label` or, in a
 * workspace, `label (folder)`.
 */
export function isExitMessage(template: string, label: string, text: string): boolean {
    const [before, after] = template.split('\n');
    const rest = before !== undefined && text.startsWith(before + label) ? text.slice(before.length + label.length) : undefined;
    return rest !== undefined && after !== undefined && (rest.startsWith(after) || (rest.startsWith(' (') && rest.includes(')' + after)));
}
