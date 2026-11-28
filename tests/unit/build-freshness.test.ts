import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const { buildStaleReason } = createRequire(import.meta.url)('../../build-freshness.js') as {
    buildStaleReason: (rootDir: string) => 'missing' | 'stale' | null;
};

const roots: string[] = [];

/** Writes a file with a modification time `seconds` after a fixed start. */
const put = (root: string, file: string, seconds: number) => {
    const full = path.join(root, file);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, '');
    utimesSync(full, 1_700_000_000 + seconds, 1_700_000_000 + seconds);
};

const project = () => {
    const root = mkdtempSync(path.join(tmpdir(), 'build-freshness-'));
    roots.push(root);
    return root;
};

afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe('buildStaleReason', () => {
    it('reports a missing build', () => {
        const root = project();
        put(root, 'src/main.tsx', 10);
        expect(buildStaleReason(root)).toBe('missing');
    });

    it('accepts a build made after the last change', () => {
        const root = project();
        put(root, 'src/views/cast/CastView.tsx', 10);
        put(root, 'package.json', 20);
        put(root, 'dist/index.html', 30);
        expect(buildStaleReason(root)).toBeNull();
    });

    it('reports a build older than a nested source file, as after a pull', () => {
        const root = project();
        put(root, 'dist/index.html', 30);
        put(root, 'src/main.tsx', 10);
        put(root, 'src/views/cast/CastView.tsx', 40);
        expect(buildStaleReason(root)).toBe('stale');
    });

    it('reports a build older than a changed dependency list', () => {
        const root = project();
        put(root, 'src/main.tsx', 10);
        put(root, 'dist/index.html', 30);
        put(root, 'package-lock.json', 40);
        expect(buildStaleReason(root)).toBe('stale');
    });

    it('ignores files the build does not read', () => {
        const root = project();
        put(root, 'src/main.tsx', 10);
        put(root, 'dist/index.html', 30);
        put(root, 'docs/TESTING.md', 40);
        put(root, 'tests/unit/a.test.ts', 40);
        expect(buildStaleReason(root)).toBeNull();
    });
});
