import { describe, expect, it } from 'vitest';
import {
    BOOKENDS_PROMPTS,
    PROMPTS,
    SAFEGUARD_PROMPTS,
    SERIAL_PROMPTS,
    SERIES_PROMPTS,
    STORY_BOARD_PROMPTS,
    STORY_FORM_PROMPTS
} from '@/prompts';
import { requiredFieldsOf, requiredTagsOf } from '@/prompts/overrides';

const MENTIONED_TAG = /<\/?([A-Za-z_][\w-]*)/g;
const TOKEN = /\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g;
const MARKER = /\[[A-Z][A-Z0-9 &/:-]{3,}\]/g;

function uniq(text: string, rx: RegExp, group = 0): string[] {
    return Array.from(new Set(Array.from(text.matchAll(rx), (m) => m[group]))).sort();
}

function contractOf(text: string) {
    return {
        requiredTags: requiredTagsOf(text),
        requiredFields: requiredFieldsOf(text),
        mentionedTags: uniq(text, MENTIONED_TAG, 1),
        tokens: uniq(text, TOKEN),
        markers: uniq(text, MARKER)
    };
}

const TABLES: Record<string, Record<string, unknown>> = {
    PROMPTS: PROMPTS as unknown as Record<string, unknown>,
    SERIES_PROMPTS: SERIES_PROMPTS as unknown as Record<string, unknown>,
    SERIAL_PROMPTS: SERIAL_PROMPTS as unknown as Record<string, unknown>,
    SAFEGUARD_PROMPTS: SAFEGUARD_PROMPTS as unknown as Record<string, unknown>,
    BOOKENDS_PROMPTS: BOOKENDS_PROMPTS as unknown as Record<string, unknown>,
    STORY_FORM_PROMPTS: STORY_FORM_PROMPTS as unknown as Record<string, unknown>,
    STORY_BOARD_PROMPTS: STORY_BOARD_PROMPTS as unknown as Record<string, unknown>
};

describe('prompt contracts', () => {
    it('keeps every tag, JSON field, token and marker the app reads', () => {
        const all: Record<string, ReturnType<typeof contractOf>> = {};
        Object.entries(TABLES).forEach(([table, prompts]) => {
            Object.keys(prompts).sort().forEach((key) => {
                const text = prompts[key];
                if (typeof text === 'string' && text.trim()) {
                    all[`${table}.${key}`] = contractOf(text);
                }
            });
        });
        expect(all).toMatchSnapshot();
    });
});
