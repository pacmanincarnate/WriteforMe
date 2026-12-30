/**
 * @module domain/continuity/secretReport
 * The story's secrets in the author's words: what is hidden, until when, what people believe
 * instead, and which clues are in the text.
 */

import { formOf, formSecretDefaults } from '@/domain/story/form';
import { isSceneWritten } from '@/domain/story/nextStep';
import type { SecretEntry } from '@/types';
import type { ContinuityStoryState } from './ledgerTypes';

type Loose = Record<string, unknown>;

export interface SecretClue {
    /** Place in the secret's own list, which is how the pipeline asks for a clue. */
    index: number;
    text: string;
    sequence: number;
    /** "In Scene 2.1" once it is in the text. */
    placed: string;
    /** Its sequence is written without it, so it can still be written in. */
    canWriteIn: boolean;
}

export interface SecretReport {
    index: number;
    id: string;
    title: string;
    truth: string;
    /** "Hidden until Sequence 8". */
    state: string;
    /** What people believe instead. */
    cover: string;
    /** What the people who know show the others. */
    masks: Array<{ name: string; text: string }>;
    /** What changes once it is out. */
    impact: string;
    clues: SecretClue[];
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const lowerFirst = (words: string): string => words.charAt(0).toLowerCase() + words.slice(1);
const record = (value: unknown): Loose => (value && typeof value === 'object' ? (value as Loose) : {});

/** Reveals of later books are stored far behind the last sequence. */
const HELD_BACK = 99;

function stateOf(secret: Loose, story: ContinuityStoryState): string {
    const status = text(secret.status).toLowerCase();
    if (status === 'revealed') {
        const scene = text(secret.revealed_in_scene);
        return scene ? `Came out in Scene ${scene}` : 'Out in the open';
    }
    const planned = Number(record(secret.reveal_anchor).sequence_number ?? secret.reveal_target_sequence);
    const sequence = planned || formSecretDefaults(formOf(story as Loose)).revealSequence;
    const book = Number(secret.reveal_book) || 0;
    const isHinted = status === 'seeded';
    if (book && sequence >= HELD_BACK) return `${isHinted ? 'Hinted at, held' : 'Held'} for Book ${book}`;
    return `${isHinted ? 'Hinted at, comes out in' : 'Hidden until'} Sequence ${sequence}`;
}

const coverOf = (secret: Loose): string =>
    text(secret.cover_story) || text(record(secret.cover_story).public_belief) || text(secret.public_cover_story);

const masksOf = (secret: Loose): SecretReport['masks'] =>
    Object.entries(record(record(secret.cover_story).character_masks)).flatMap(([name, mask]) => {
        const { apparent_flaw, trait_mask, history_mask, public_interview_voice } = record(mask);
        const shown = [mask, apparent_flaw, trait_mask, history_mask, public_interview_voice].map(text).find(Boolean);
        return shown ? [{ name, text: shown }] : [];
    });

function cluesOf(secret: Loose, story: ContinuityStoryState): SecretClue[] {
    const clues = Array.isArray(secret.clue_schedule) ? secret.clue_schedule : secret.clues;
    const sequences = (story.sequences || []) as Array<{ number?: unknown }>;
    const scenes = (story.scenes || {}) as Record<string, unknown[] | undefined>;
    return (Array.isArray(clues) ? clues : []).flatMap((entry, index): SecretClue[] => {
        const clue = record(entry);
        const words = text(clue.behavioral_directive) || text(clue.directive);
        if (!words) return [];
        const sequence = Number(clue.sequence_number) || 2;
        const numbered = sequences.findIndex(({ number }) => Number(number) === sequence);
        const at = numbered === -1 ? sequence - 1 : numbered;
        const isWritten = (scenes[String(at)] || []).some((_, scene) => isSceneWritten(story, { sequence: at, scene }));
        const scene = text(clue.seeded_in_scene);
        return [
            {
                index,
                text: words,
                sequence,
                placed: clue.seeded_in_prose ? (scene ? `In Scene ${scene}` : 'In the text') : '',
                canWriteIn: isWritten && !clue.seeded_in_prose && Boolean(secret.id)
            }
        ];
    });
}

export function buildSecretReports(story: ContinuityStoryState): SecretReport[] {
    const vault: unknown[] = Array.isArray(story.secret_vault) ? story.secret_vault : [];
    return vault.flatMap((entry, index): SecretReport[] => {
        if (!entry || typeof entry !== 'object') return [];
        const secret = entry as Loose;
        const state = stateOf(secret, story);
        return [
            {
                index,
                id: String(secret.id || index),
                title: text(secret.title) || `Secret ${index + 1}`,
                truth: text(secret.truth) || text(secret.description),
                state: secret.category === 'red_herring' ? `Red herring, ${lowerFirst(state)}` : state,
                cover: coverOf(secret),
                masks: masksOf(secret),
                impact: text(secret.climax_impact),
                clues: cluesOf(secret, story)
            }
        ];
    });
}

export interface SecretDraft {
    title: string;
    truth: string;
    cover: string;
}

/** Writes the author's words back to where the secret keeps them; everything else stays. */
export function saveSecret<T extends ContinuityStoryState>(story: T, index: number, draft: SecretDraft): T {
    const vault = (Array.isArray(story.secret_vault) ? story.secret_vault : []) as SecretEntry[];
    const withDraft = (secret: SecretEntry): SecretEntry => {
        const saved: SecretEntry = { ...secret, title: draft.title, truth: draft.truth };
        if (draft.cover === coverOf(secret)) return saved;
        const isPlainText = typeof secret.cover_story === 'string';
        const cover = isPlainText ? draft.cover : { ...record(secret.cover_story), public_belief: draft.cover };
        return { ...saved, cover_story: cover } as SecretEntry;
    };
    return { ...story, secret_vault: vault.map((secret, at) => (at === index ? withDraft(secret) : secret)) };
}
