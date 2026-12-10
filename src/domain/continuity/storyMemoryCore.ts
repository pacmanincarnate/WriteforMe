/**
 * @module domain/continuity/storyMemoryCore
 * Hierarchical StoryMemory container, safe normalization, plot-delta sanitization, and
 * deterministic zero-LLM fallback scene deltas.
 */

import { DEFAULT_STORY_FORM } from '@/config/storyForms';
import { actForSequence, parseActNumber } from '@/domain/story';
import type { StoryForm, StoryMemory, StoryMemoryActEntry, StoryMemorySceneEntry, StoryMemorySequenceEntry } from '@/types';

/** Word-count threshold above which an unstructured `story_so_far` is flagged as needing compression. */
export const STORY_SO_FAR_BLOATED_WORD_THRESHOLD = 1200;

/** Creates a blank hierarchical `StoryMemory` container. */
export function createEmptyStoryMemory(): StoryMemory {
    return {
        acts: {},
        sequences: {},
        scenes: {}
    };
}

/** The optional fields scene recall ranks by, cleaned; absent ones are left off the entry. */
export function sceneRecallFields(
    entry: Record<string, unknown>
): Pick<StoryMemorySceneEntry, 'importance' | 'characters' | 'place'> {
    const out: Pick<StoryMemorySceneEntry, 'importance' | 'characters' | 'place'> = {};
    const importance = Number(entry.importance);
    if (Number.isFinite(importance) && importance >= 1) {
        out.importance = Math.min(10, Math.round(importance));
    }
    if (Array.isArray(entry.characters)) {
        const names = entry.characters
            .filter((c): c is string => typeof c === 'string')
            .map((c) => c.trim())
            .filter(Boolean);
        if (names.length > 0) out.characters = names;
    }
    if (typeof entry.place === 'string' && entry.place.trim()) out.place = entry.place.trim();
    return out;
}

/**
 * Normalizes and shallow-clones any partial or legacy `story_memory` object safely. `form` is
 * only read for a stored sequence entry that has lost its act; callers that hold the story
 * pass `formOf(story)`.
 */
export function ensureStoryMemory(raw: unknown, form: StoryForm = DEFAULT_STORY_FORM): StoryMemory {
    if (!raw || typeof raw !== 'object') {
        return createEmptyStoryMemory();
    }
    const rec = raw as Record<string, unknown>;
    const actsRaw = rec.acts && typeof rec.acts === 'object' ? (rec.acts as Record<string, unknown>) : {};
    const seqsRaw =
        rec.sequences && typeof rec.sequences === 'object'
            ? (rec.sequences as Record<string, unknown>)
            : {};
    const scenesRaw =
        rec.scenes && typeof rec.scenes === 'object' ? (rec.scenes as Record<string, unknown>) : {};

    const acts: Record<string, StoryMemoryActEntry> = {};
    Object.entries(actsRaw).forEach(([k, v]) => {
        if (!v || typeof v !== 'object') return;
        const entry = v as Record<string, unknown>;
        const summary = typeof entry.summary === 'string' ? entry.summary.trim() : '';
        if (!summary) return;
        acts[k] = {
            actNumber: Number(entry.actNumber) || parseInt(k, 10) || 1,
            title: typeof entry.title === 'string' ? entry.title : '',
            summary,
            updatedAt: Number(entry.updatedAt) || 0
        };
    });

    const sequences: Record<string, StoryMemorySequenceEntry> = {};
    Object.entries(seqsRaw).forEach(([k, v]) => {
        if (!v || typeof v !== 'object') return;
        const entry = v as Record<string, unknown>;
        const summary = typeof entry.summary === 'string' ? entry.summary.trim() : '';
        if (!summary) return;
        const seqIdx = Number.isFinite(Number(entry.seqIdx)) ? Number(entry.seqIdx) : parseInt(k, 10) || 0;
        const seqNumber = Number(entry.seqNumber) || seqIdx + 1;
        sequences[k] = {
            seqIdx,
            seqNumber,
            parentAct: Number(entry.parentAct) || actForSequence(seqNumber, form),
            title: typeof entry.title === 'string' ? entry.title : '',
            summary,
            sceneCount: Number(entry.sceneCount) || 0,
            updatedAt: Number(entry.updatedAt) || 0
        };
    });

    const scenes: Record<string, StoryMemorySceneEntry> = {};
    Object.entries(scenesRaw).forEach(([k, v]) => {
        if (!v || typeof v !== 'object') return;
        const entry = v as Record<string, unknown>;
        const synopsis = typeof entry.synopsis === 'string' ? sanitizeScenePlotDelta(entry.synopsis) : '';
        if (!synopsis) return;
        const [rawSeq, rawSc] = k.split('-').map((n) => parseInt(n, 10));
        const seqIdx = Number.isFinite(Number(entry.seqIdx)) ? Number(entry.seqIdx) : Number.isFinite(rawSeq) ? rawSeq : 0;
        const sceneIdx = Number.isFinite(Number(entry.sceneIdx))
            ? Number(entry.sceneIdx)
            : Number.isFinite(rawSc)
              ? rawSc
              : 0;
        scenes[k] = {
            key: typeof entry.key === 'string' && entry.key ? entry.key : k,
            seqIdx,
            sceneIdx,
            sceneNumber:
                typeof entry.sceneNumber === 'string' && entry.sceneNumber
                    ? entry.sceneNumber
                    : `${seqIdx + 1}.${sceneIdx + 1}`,
            title: typeof entry.title === 'string' ? entry.title : `Scene ${seqIdx + 1}.${sceneIdx + 1}`,
            synopsis,
            updatedAt: Number(entry.updatedAt) || 0,
            ...sceneRecallFields(entry)
        };
    });

    const result: StoryMemory = { acts, sequences, scenes };
    if (typeof rec.lastHandoffDossier === 'string' && rec.lastHandoffDossier.trim()) {
        result.lastHandoffDossier = rec.lastHandoffDossier.trim();
    }
    if (typeof rec.manualBaseText === 'string' && rec.manualBaseText.trim()) {
        result.manualBaseText = rec.manualBaseText.trim();
    }
    return result;
}

/**
 * Strips Continuity Bridge terminal spatial/interaction tags, stray XML wrappers,
 * and markdown headers so stored synopses remain pure narrative plot deltas.
 */
export function sanitizeScenePlotDelta(raw: string): string {
    if (!raw || typeof raw !== 'string') return '';
    const cleanedLines = raw
        .replace(/```[\s\S]*?```/g, (block) => block.replace(/```(?:xml|markdown|md)?/gi, '').replace(/```/g, ''))
        .replace(/<\/?(?:response|story_so_far|compressed_sequence_summary|compressed_summary|synopsis|scene_synopsis)[^>]*>/gi, '')
        .split(/\r?\n/)
        .filter((line) => !/^\s*(?:[-*•]\s*)?\[TERMINAL SPATIAL\s*&?\s*INTERACTION STATE\]\s*:?/i.test(line))
        .filter((line) => !/^\s*(?:[-*•]\s*)?\[Immediate Preceding Scene Handoff[^\]]*\]\s*:?/i.test(line))
        .map((line) => line.replace(/^#{1,6}\s+/, '').trim());

    return cleanedLines
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/** Extracts drafted prose text from a `story.prose[key]` slot. */
export function extractProseText(entry: unknown): string {
    if (!entry) return '';
    if (typeof entry === 'string') return entry.trim();
    if (typeof entry === 'object') {
        const rec = entry as Record<string, unknown>;
        const candidate = rec.final || rec.prose || rec.text || rec.draft;
        return typeof candidate === 'string' ? candidate.trim() : '';
    }
    return '';
}

/** Resolves a sequence's parent Act number, falling back to the act the story's form puts it in. */
export function resolveSequenceParentAct(
    seq: Record<string, unknown> | undefined,
    sequenceIndex: number,
    form: StoryForm
): number {
    const seqNumber = Number(seq?.number) || sequenceIndex + 1;
    const fallback = actForSequence(seqNumber, form);
    return parseActNumber(seq?.parent_act != null ? seq.parent_act : fallback, fallback);
}

/**
 * Deterministic zero-LLM fallback scene delta built from the scene blueprint (and optional
 * prose excerpt) when Archivist returns `{}` or omits `scene_synopsis`.
 */
export function buildFallbackSceneDelta(
    scene: Record<string, unknown>,
    sequenceIndex: number,
    sceneIdx: number,
    proseText?: string
): string {
    const sceneNumber =
        typeof scene?.number === 'string' || typeof scene?.number === 'number'
            ? String(scene.number).trim()
            : `${sequenceIndex + 1}.${sceneIdx + 1}`;
    const title = typeof scene?.title === 'string' && scene.title.trim() ? scene.title.trim() : `Scene ${sceneNumber}`;
    const pov =
        typeof scene?.pov_character === 'string' && scene.pov_character.trim()
            ? scene.pov_character.trim()
            : '';
    const objective =
        (typeof scene?.objective === 'string' && scene.objective.trim()) ||
        (typeof scene?.goal === 'string' && scene.goal.trim()) ||
        (typeof scene?.scene_objective === 'string' && scene.scene_objective.trim()) ||
        '';
    const exitHook =
        (typeof scene?.exit_hook === 'string' && scene.exit_hook.trim()) ||
        (typeof scene?.outcome === 'string' && scene.outcome.trim()) ||
        '';

    let valueShiftNote = '';
    const vs = scene?.value_shift;
    if (typeof vs === 'string' && vs.trim()) {
        valueShiftNote = vs.trim();
    } else if (vs && typeof vs === 'object') {
        const vsRec = vs as Record<string, unknown>;
        const start = typeof vsRec.start_state === 'string' ? vsRec.start_state.trim() : '';
        const end = typeof vsRec.end_state === 'string' ? vsRec.end_state.trim() : '';
        if (start && end) valueShiftNote = `${start} to ${end}`;
    }

    const parts: string[] = [];
    if (pov && objective) {
        parts.push(`In "${title}" (Scene ${sceneNumber}), ${pov} pursues the objective: ${objective.replace(/[.]+$/, '')}.`);
    } else if (objective) {
        parts.push(`In "${title}" (Scene ${sceneNumber}), the action centers on: ${objective.replace(/[.]+$/, '')}.`);
    } else {
        parts.push(`In "${title}" (Scene ${sceneNumber}), the dramatized events advance the active sequence.`);
    }

    if (valueShiftNote) {
        parts.push(`Dramatic shift: ${valueShiftNote.replace(/[.]+$/, '')}.`);
    }
    if (exitHook) {
        parts.push(`Outcome: ${exitHook.replace(/[.]+$/, '')}.`);
    } else if (proseText && proseText.trim().length > 0 && !objective) {
        const snippet = proseText.trim().replace(/\s+/g, ' ').slice(0, 140).trim();
        parts.push(`Dramatized beat: ${snippet}${proseText.trim().length > 140 ? '...' : ''}`);
    }

    return sanitizeScenePlotDelta(parts.join(' '));
}
