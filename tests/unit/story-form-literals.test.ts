import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * A story's shape comes from its form (`formOf(story)`, `docs/STORY_FORMS.md`). No source file
 * may name the old fixed shape: three acts, eight sequences, split 2-4-2.
 *
 * `PENDING` lists the files that still do. Each is cleared by a later step of the story forms
 * work. Remove a file from the list when it is clean; never add one.
 */
const PENDING = new Set([
    // Planner prompts, critics, repair of cut-off replies and gate text.
    'src/pipeline/arcAndActs.ts',
    'src/prompts/tiers/structure.ts',
    'src/prompts/tiers/continuity.ts',
    'src/config/narrativeStructurePrompts.ts',
    'src/config/pipelineSteps.ts',
    'src/domain/validation/completenessNormalizers.ts',
    // Bookends, series and serial.
    'src/prompts/tiers/bookends.ts',
    'src/domain/series/threads.ts',
    'src/domain/series/prompts.ts',
    'src/domain/serial/story.ts',
    'src/pipeline/series.ts',
    'src/pipeline/continuityPipeline.ts',
    'src/pipeline/proseContext.ts'
]);

/** The default form is the one place the old shape is written down. */
const ALLOWED = new Set(['src/config/storyForms.ts']);

const PATTERNS: RegExp[] = [
    /\b(8|eight)[- ]sequences?\b/i,
    /\b(all 3|three|3) acts\b/i,
    /\b2-4-2\b/,
    /sequences?\w*(\?\.|\.)length\s*(<|<=|>=|===|!==)\s*8\b/i,
    /sequenceCount\s*=\s*8\b/,
    /(sequences?\w*(\?\.|\.)length|sequenceCount)[^\n]*\|\|\s*8\b/i,
    /\bsq\s*<\s*8\b/
];

function sourceFiles(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return sourceFiles(full);
        return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
    });
}

const root = process.cwd();
const offenders = (): Map<string, string[]> => {
    const found = new Map<string, string[]>();
    for (const file of sourceFiles(path.join(root, 'src'))) {
        const rel = path.relative(root, file).split(path.sep).join('/');
        if (ALLOWED.has(rel)) continue;
        const hits = fs
            .readFileSync(file, 'utf8')
            .split('\n')
            .map((line, i) => ({ line, n: i + 1 }))
            .filter(({ line }) => PATTERNS.some((pattern) => pattern.test(line)))
            .map(({ line, n }) => `${rel}:${n} ${line.trim().slice(0, 100)}`);
        if (hits.length) found.set(rel, hits);
    }
    return found;
};

describe('story shape literals', () => {
    const found = offenders();

    it('names the fixed shape nowhere outside the pending list', () => {
        const fresh = [...found.entries()]
            .filter(([file]) => !PENDING.has(file))
            .flatMap(([, hits]) => hits);
        expect(fresh).toEqual([]);
    });

    it('keeps no file on the pending list once it is clean', () => {
        const stale = [...PENDING].filter((file) => !found.has(file));
        expect(stale).toEqual([]);
    });
});
