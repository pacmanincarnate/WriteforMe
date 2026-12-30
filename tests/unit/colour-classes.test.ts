/**
 * Colour classes and small text. Tailwind drops a class it cannot make without a word: the text or
 * line then takes a colour nobody chose, such as a white border in dark mode. So every colour class
 * in `src` has to be one that Tailwind makes.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import { describe, expect, it } from 'vitest';
import config from '../../tailwind.config';

const filesIn = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory()
            ? filesIn(join(dir, entry.name))
            : entry.name.endsWith('.tsx') && !entry.name.startsWith('CoverStyleCompositions')
              ? [join(dir, entry.name)]
              : []
    );
/** The pictures of book covers are drawn small on purpose. */
const files = filesIn('src').map((path) => ({ path, text: readFileSync(path, 'utf8') }));

const colours = Object.keys((config.theme?.extend?.colors ?? {}) as Record<string, unknown>).join('|');
const VARIANTS = '(?<![\\w/-])(?:[a-z0-9-]+(?:/[a-z]+)?:)*';
const END = '(?:/\\d+)?(?![\\w/-])';
/** Any name behind the prefixes that take colours and little else, and our own colours behind the rest. */
const COLOUR_CLASS = new RegExp(
    `${VARIANTS}(?:(?:from|via|to|fill|stroke|accent|placeholder)-(?:${colours})(?:-[a-z0-9]+)*|(?:bg|text|border|ring|divide)-[a-z]+(?:-[a-z0-9]+)*)${END}`,
    'g'
);
/** Words in the text of the app that only look like a class. */
const NOT_A_CLASS = ['text-to-image'];
const usedIn = (text: string): string[] => (text.match(COLOUR_CLASS) ?? []).filter((name) => !NOT_A_CLASS.includes(name));

describe('colour classes', () => {
    it('are all classes that Tailwind can make', async () => {
        const used = [...new Set(files.flatMap(({ text }) => usedIn(text)))].sort();
        expect(used.length).toBeGreaterThan(100);
        const { root } = await postcss([
            tailwind({ ...config, content: [{ raw: used.join(' ') }] })
        ]).process('@tailwind utilities;', { from: undefined });
        const made = new Set<string>();
        root.walkRules((rule) => {
            for (const name of rule.selector.match(/\.(?:\\.|[\w-])+/g) ?? []) {
                made.add(name.slice(1).replace(/\\/g, ''));
            }
        });
        const missing = used.filter((name) => !made.has(name));
        const where = missing.map((name) => `${name}: ${files.filter(({ text }) => usedIn(text).includes(name))[0].path}`);
        expect(where).toEqual([]);
    });

    it('leave ring-inset to mean where a ring sits, not its colour', async () => {
        const { css } = await postcss([
            tailwind({ ...config, content: [{ raw: 'ring-2 ring-inset ring-gold' }] })
        ]).process('@tailwind utilities;', { from: undefined });
        expect(css.match(/--tw-ring-color:[^;]+/g)).toHaveLength(1);
        expect(css).toContain('--tw-ring-inset: inset');
    });
});

describe('text size', () => {
    it('is never under 12 px, except on the pictures of book covers', () => {
        const small = files
            .filter(({ text }) => (text.match(/text-\[(0?\.\d+)rem\]/g) ?? []).some((size) => parseFloat(size.slice(6)) < 0.75))
            .map(({ path }) => path);
        expect(small).toEqual([]);
    });
});

describe('labels', () => {
    it('are in sentence case, not in capitals made by a class', () => {
        const capitals = files.filter(({ text }) => /(?<![:\w-])uppercase(?![\w-])/.test(text)).map(({ path }) => path);
        expect(capitals).toEqual([]);
    });
});
