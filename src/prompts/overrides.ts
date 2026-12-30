/**
 * @module prompts/overrides
 * Lets a user reword the core system prompts without breaking the pipeline.
 *
 * - A user's wording is stored apart from the shipped default, with a copy of the default it
 *   replaced. An update that changes the default leaves their wording alone and flags it.
 * - A save is refused when it drops an XML tag the default tells the model to write, because the
 *   parsers read those tags.
 * - `applyPromptOverrides` writes the wording in use into the live `PROMPTS` registry, which every
 *   pipeline call reads at call time.
 */

import { PROMPTS } from './index';
import { PROMPT_CATALOG } from './promptCatalog';
import { BOOKENDS_PROMPTS } from './tiers/bookendPrompts';
import { STORY_BOARD_PROMPTS } from './tiers/storyBoard';
import { STORY_FORM_PROMPTS } from './tiers/storyForm';
import { CONCEPT_PROMPTS } from './tiers/concept';
import { CONTINUITY_PROMPTS } from './tiers/continuity';
import { EDITORIAL_PROMPTS } from './tiers/editorial';
import { PROSE_PROMPTS } from './tiers/prosePrompts';
import { SAFEGUARD_PROMPTS } from './tiers/safeguards';
import { SERIAL_PROMPTS } from './tiers/serialPrompts';
import { SERIES_PROMPTS } from './tiers/seriesPrompts';
import { STRUCTURE_PROMPTS } from './tiers/structurePrompts';

export interface PromptOverride {
    text: string;
    /** A fingerprint of the shipped wording this replaced, so a later change to the default can be flagged. */
    defaultHash: string;
    updatedAt: number;
}

export type PromptOverrides = Record<string, PromptOverride>;

export interface EditablePromptView {
    key: string;
    group: string;
    label: string;
    description: string;
    /** The wording in use. */
    text: string;
    default: string;
    customized: boolean;
    /** Saved against an older default: their wording stays, and a newer default exists. */
    outdated: boolean;
    /** Their wording no longer fits the current default (a new required tag), so the default is in use. */
    problem: string | null;
}

type PromptTable = Record<string, string>;

/** A short fingerprint of a wording. Storing it, not the whole default, keeps saved settings small. */
export function promptFingerprint(text: string): string {
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) {
        const ch = text.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return `${text.length}:${(h2 >>> 0).toString(36)}${(h1 >>> 0).toString(36)}`;
}

/** Where the shipped prompts live. The registry spreads most of them; some calls read a table itself. */
export const PROMPT_TABLES: readonly PromptTable[] = [
    CONCEPT_PROMPTS,
    STRUCTURE_PROMPTS,
    PROSE_PROMPTS,
    CONTINUITY_PROMPTS,
    EDITORIAL_PROMPTS,
    SERIES_PROMPTS,
    SERIAL_PROMPTS,
    SAFEGUARD_PROMPTS,
    BOOKENDS_PROMPTS,
    STORY_FORM_PROMPTS,
    STORY_BOARD_PROMPTS
].map((table) => table as unknown as PromptTable);

/** Old names in the registry that must follow the prompt they alias. */
const ALIASES: Record<string, string[]> = {
    writingAgent: ['writing'],
    characterDevelopment: ['characterDeveloper'],
    storyArc: ['storyArcPlanner'],
    actAgent: ['actDivisionPlanner'],
    sequenceAgent: ['sequencePlanner'],
    scenePlannerAgent: ['sceneRosterPlanner', 'sceneRosterAgent', 'sceneExpanderAgent'],
    sceneReview: ['sceneRosterReview', 'sceneExpanderReview'],
    sequenceCompressorAgent: ['storySoFarAgent'],
    surgicalEditorStructural: ['surgicalEditorSceneExpansion', 'surgicalMRUChoreographer'],
    editorialTribunalAgent: ['editorialInvestigatorAgent']
};

interface EditableEntry {
    key: string;
    group: string;
    label: string;
    description: string;
    default: string;
    /** Every object a pipeline call may read this prompt from. */
    homes: PromptTable[];
}

function buildEntries(): Map<string, EditableEntry> {
    const registry = PROMPTS as unknown as PromptTable;
    const entries = new Map<string, EditableEntry>();
    PROMPT_CATALOG.forEach(({ title: group, prompts }) =>
        prompts.forEach(([key, label, description]) => {
            const table = PROMPT_TABLES.find((candidate) => typeof candidate[key] === 'string') ?? registry;
            if (typeof table[key] !== 'string' || !table[key].trim()) return;
            const homes = [...new Set([registry, table])].filter(
                (home) => Object.getOwnPropertyDescriptor(home, key)?.writable
            );
            entries.set(key, { key, group, label, description, default: table[key], homes });
        })
    );
    return entries;
}

/** Built once at load, before any override is applied, so `default` is always the shipped wording. */
const ENTRIES = buildEntries();

const CLOSING_TAG = /<\/([A-Za-z_][\w-]*)\s*>/g;
const SELF_CLOSING_TAG = /<([A-Za-z_][\w-]*)\b[^<>]*\/>/g;

/** XML tags the default shows the model writing: any it closes, or writes self-closed. */
export function requiredTagsOf(defaultText: string): string[] {
    const found = new Set<string>();
    for (const match of defaultText.matchAll(CLOSING_TAG)) found.add(match[1]);
    for (const match of defaultText.matchAll(SELF_CLOSING_TAG)) found.add(match[1]);
    return Array.from(found).sort();
}

const JSON_FIELD = /"([A-Za-z_]\w*)"\s*:/g;

/** JSON field names the default shows the model writing (`"name": ...`). */
export function requiredFieldsOf(defaultText: string): string[] {
    const found = new Set<string>();
    for (const match of defaultText.matchAll(JSON_FIELD)) found.add(match[1]);
    return Array.from(found).sort();
}

/** How many missing marks a problem names before it only counts them. */
const NAMED_MARKS = 8;

/** Why the wording would break the prompt, in words the user can act on, or null. */
export function promptProblems(defaultText: string, wording: string): string | null {
    if (!wording.trim()) return 'The text is empty';
    const missing = [
        ...requiredTagsOf(defaultText)
            .filter((tag) => !new RegExp(`</?${tag}(?![\\w-])`).test(wording))
            .map((tag) => `<${tag}>`),
        ...requiredFieldsOf(defaultText)
            .map((name) => `"${name}"`)
            .filter((mark) => !wording.includes(mark))
    ];
    if (missing.length === 0) return null;
    const more = missing.length > NAMED_MARKS ? ` and ${missing.length - NAMED_MARKS} more` : '';
    return `Missing: ${missing.slice(0, NAMED_MARKS).join(', ')}${more}. The app reads the answer by ${missing.length === 1 ? 'it' : 'these'}.`;
}

export function isEditablePrompt(key: string): boolean {
    return ENTRIES.has(key);
}

export function viewPrompt(key: string, overrides: PromptOverrides): EditablePromptView | null {
    const entry = ENTRIES.get(key);
    if (!entry) return null;
    const saved = overrides[key];
    const problem = saved ? promptProblems(entry.default, saved.text) : null;
    return {
        key,
        group: entry.group,
        label: entry.label,
        description: entry.description,
        text: saved ? saved.text : entry.default,
        default: entry.default,
        customized: Boolean(saved),
        outdated: Boolean(saved && saved.defaultHash !== promptFingerprint(entry.default)),
        problem
    };
}

export function listEditablePrompts(overrides: PromptOverrides): EditablePromptView[] {
    return Array.from(ENTRIES.keys()).map((key) => viewPrompt(key, overrides) as EditablePromptView);
}

export type SavePromptResult = { ok: true; overrides: PromptOverrides } | { ok: false; error: string };

/** Saves a wording after checking it. Saving the default wording removes the override. */
export function savePromptOverride(overrides: PromptOverrides, key: string, wording: string, now = Date.now()): SavePromptResult {
    const entry = ENTRIES.get(key);
    if (!entry) return { ok: false, error: `There is no editable prompt named "${key}".` };
    const problem = promptProblems(entry.default, wording);
    if (problem) return { ok: false, error: problem };
    const next = { ...overrides };
    if (wording === entry.default) delete next[key];
    else next[key] = { text: wording, defaultHash: promptFingerprint(entry.default), updatedAt: now };
    return { ok: true, overrides: next };
}

export function resetPromptOverride(overrides: PromptOverrides, key: string): PromptOverrides {
    const next = { ...overrides };
    delete next[key];
    return next;
}

/** Stored overrides from JSON, dropping anything that is not one. */
export function parsePromptOverrides(raw: unknown): PromptOverrides {
    let value: unknown = raw;
    if (typeof raw === 'string') {
        try {
            value = JSON.parse(raw);
        } catch {
            return {};
        }
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const found: PromptOverrides = {};
    Object.entries(value as Record<string, unknown>).forEach(([key, item]) => {
        const row = item as Partial<PromptOverride> | null;
        if (!ENTRIES.has(key) || !row || typeof row.text !== 'string' || !row.text.trim()) return;
        found[key] = {
            text: row.text,
            defaultHash: typeof row.defaultHash === 'string' ? row.defaultHash : '',
            updatedAt: Number(row.updatedAt) || 0
        };
    });
    return found;
}

/**
 * Puts the wording in use into the live registry: the user's where it still fits the current
 * default, the shipped wording everywhere else. Safe to call again whenever overrides change.
 */
export function applyPromptOverrides(overrides: PromptOverrides): void {
    const registry = PROMPTS as unknown as PromptTable;
    ENTRIES.forEach((entry) => {
        const saved = overrides[entry.key];
        const text = saved && !promptProblems(entry.default, saved.text) ? saved.text : entry.default;
        entry.homes.forEach((home) => {
            home[entry.key] = text;
        });
        (ALIASES[entry.key] || []).forEach((alias) => {
            registry[alias] = text;
        });
    });
}

export const PROMPT_EXPORT_KIND = 'ellipsisprose-prompts';

export interface PromptExportFile {
    kind: typeof PROMPT_EXPORT_KIND;
    version: 1;
    exportedAt: string;
    prompts: PromptOverrides;
}

/** The file Export writes: the user's reworded prompts and nothing else. */
export function exportPromptOverrides(overrides: PromptOverrides, now = Date.now()): PromptExportFile {
    return {
        kind: PROMPT_EXPORT_KIND,
        version: 1,
        exportedAt: new Date(now).toISOString(),
        prompts: parsePromptOverrides(overrides)
    };
}

export interface PromptImportReport {
    /** The prompts taken from the file. */
    imported: Array<{ key: string; label: string }>;
    /** Labels of those that replace a different wording the user had saved. */
    replaced: string[];
    /** Labels of those that miss a tag this version reads: kept, but the default stays in use. */
    notInUse: string[];
    /** Names in the file that are not prompts in this version. */
    unknown: string[];
}

export type ImportPromptsResult =
    | { ok: true; overrides: PromptOverrides; report: PromptImportReport }
    | { ok: false; error: string };

const NOT_AN_EXPORT = 'That file holds no prompts from this app';

/**
 * Merges an exported file into the saved wordings. A prompt in the file replaces the saved one of
 * the same name; prompts the file does not mention are left alone. A wording that lacks a tag this
 * version needs is still kept, flagged the same way an update would flag it.
 */
export function importPromptOverrides(
    overrides: PromptOverrides,
    raw: unknown,
    now = Date.now()
): ImportPromptsResult {
    let file: unknown = raw;
    if (typeof raw === 'string') {
        try {
            file = JSON.parse(raw);
        } catch {
            return { ok: false, error: NOT_AN_EXPORT };
        }
    }
    const shape = file as { kind?: unknown; prompts?: unknown } | null;
    const table = shape && typeof shape === 'object' && !Array.isArray(shape) ? shape.prompts : null;
    if (shape?.kind !== PROMPT_EXPORT_KIND || !table || typeof table !== 'object' || Array.isArray(table)) {
        return { ok: false, error: NOT_AN_EXPORT };
    }

    const next = { ...overrides };
    const report: PromptImportReport = { imported: [], replaced: [], notInUse: [], unknown: [] };
    Object.entries(table as Record<string, unknown>).forEach(([key, item]) => {
        const entry = ENTRIES.get(key);
        if (!entry) {
            report.unknown.push(key);
            return;
        }
        const row = (typeof item === 'string' ? { text: item } : item) as Partial<PromptOverride> | null;
        if (!row || typeof row.text !== 'string' || !row.text.trim()) return;
        if (row.text === entry.default) {
            delete next[key];
            return;
        }
        if (overrides[key] && overrides[key].text !== row.text) report.replaced.push(entry.label);
        next[key] = {
            text: row.text,
            defaultHash:
                typeof row.defaultHash === 'string' && row.defaultHash
                    ? row.defaultHash
                    : promptFingerprint(entry.default),
            updatedAt: Number(row.updatedAt) || now
        };
        report.imported.push({ key, label: entry.label });
        if (promptProblems(entry.default, row.text)) report.notInUse.push(entry.label);
    });

    if (report.imported.length === 0) {
        return {
            ok: false,
            error:
                report.unknown.length > 0
                    ? 'This version has none of the prompts in that file'
                    : 'Nothing in that file differs from the default'
        };
    }
    return { ok: true, overrides: next, report };
}
