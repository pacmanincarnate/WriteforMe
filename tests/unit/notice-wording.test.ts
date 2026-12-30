import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { STORY_RESET_STAGES } from '@/domain/lifecycle';

/**
 * What the app tells the writer while they work is in plain words: see "Wording" in
 * `docs/TOASTS.md`. This reads every notice, question and running step in `src` and names each line
 * that breaks a rule.
 */
const SPOKEN = new Set(['showToast', 'setLoadingStep', 'requestConfirm', 'endAutopilotRun', 'runAudioJob', 'reportStepFailure']);

/** The parts of a question that a writer reads. */
const QUESTION_PARTS = new Set(['title', 'message', 'confirmLabel', 'cancelLabel', 'secondaryLabel']);

const RULES: Array<[string, RegExp]> = [
    ['shouts', /!/],
    ['three full stops where nothing trails off', /\.\.\./],
    ['straight quotes', /"/],
    ['says that code failed, not what became of the work', /\bfailed\b|\bsuccessfully\b/i],
    ['asks nicely instead of saying what is missing', /\bplease\b/i],
    [
        'a word from the code',
        /\b(tier|gate|rsi|xml|json|csv|payload|surgical(ly)?|escalat\w*|upstream|epistemic|embeddings?|vectors?|ledger|coord(inate)?s?|agent|prompt|patch(ed|ing)?|directive|blueprint|canon|slop|tts)\b/i
    ]
];

/** A notice is a line, not a paragraph. The text of a question is a paragraph and keeps its full stop. */
const FULL_STOP: [string, RegExp] = ['one sentence with a full stop', /^(?!.*[.?:] )(?!….*…).*\.$/];

const rulesFor = (name: string): Array<[string, RegExp]> =>
    name === 'requestConfirm' ? RULES : [...RULES, FULL_STOP];

function sourceFiles(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return sourceFiles(full);
        return /\.tsx?$/.test(entry.name) ? [full] : [];
    });
}

/** The literal text in an expression, leaving out what is computed and what other functions are given. */
function wordsIn(node: ts.Node): string[] {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
    if (ts.isTemplateExpression(node)) {
        const whole = [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join('…');
        return [whole, ...node.templateSpans.flatMap((span) => wordsIn(span.expression))];
    }
    if (ts.isConditionalExpression(node)) return [...wordsIn(node.whenTrue), ...wordsIn(node.whenFalse)];
    if (ts.isBinaryExpression(node)) return [...wordsIn(node.left), ...wordsIn(node.right)];
    if (ts.isParenthesizedExpression(node)) return wordsIn(node.expression);
    if (ts.isObjectLiteralExpression(node)) {
        return node.properties.flatMap((part) =>
            ts.isPropertyAssignment(part) && QUESTION_PARTS.has(part.name.getText())
                ? wordsIn(part.initializer)
                : []
        );
    }
    return [];
}

/** The name of what is called. `showToastRef.current(…)` is a call of `showToast`. */
const calledName = (call: ts.CallExpression): string => {
    const called = call.expression;
    if (ts.isIdentifier(called)) return called.text;
    if (!ts.isPropertyAccessExpression(called)) return '';
    if (called.name.text !== 'current') return called.name.text;
    const held = called.expression;
    const ref = ts.isIdentifier(held) ? held.text : ts.isPropertyAccessExpression(held) ? held.name.text : '';
    return ref.replace(/Ref$/, '');
};

function brokenRules(file: string): string[] {
    const text = fs.readFileSync(file, 'utf8');
    if (![...SPOKEN].some((name) => text.includes(name))) return [];
    const kind = file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
    const found: string[] = [];
    const visit = (node: ts.Node): void => {
        if (ts.isCallExpression(node) && SPOKEN.has(calledName(node))) {
            const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
            for (const words of node.arguments.slice(0, 2).flatMap(wordsIn)) {
                for (const [why, pattern] of rulesFor(calledName(node))) {
                    if (pattern.test(words)) {
                        found.push(`${path.relative(process.cwd(), file)}:${line} ${why}: ${words}`);
                    }
                }
            }
        }
        ts.forEachChild(node, visit);
    };
    visit(source);
    return found;
}

describe('notices, questions and running steps', () => {
    it('are in plain words', () => {
        expect(sourceFiles(path.join(process.cwd(), 'src')).flatMap(brokenRules)).toEqual([]);
    });

    it('also in the table of what can be deleted from a story', () => {
        const broken = (rules: Array<[string, RegExp]>, words: string) =>
            rules.filter(([, pattern]) => pattern.test(words)).map(([why]) => `${why}: ${words}`);
        for (const { what, message, doneMessage } of Object.values(STORY_RESET_STAGES)) {
            expect(broken(RULES, `Delete the ${what}? ${message}`)).toEqual([]);
            expect(broken(rulesFor('showToast'), doneMessage)).toEqual([]);
        }
    });
});
