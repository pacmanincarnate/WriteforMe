/**
 * @module config/storyFormSequenceGuides
 * Per-form meso-planning craft guides for the Sequence Agent across all bank structures,
 * with clean role/position fallback for blank_board and custom/saved forms.
 */
import {
    formPhaseForSequence,
    formSequenceCount,
    type SequenceBatch
} from '@/domain/story/form';
import type { FormSequence, FormSequenceRole, StoryForm } from '@/types';
import { escapeXml } from '@/utils';
import { CLASSIC_FORM_SEQUENCE_GUIDES } from './storyFormGuidesClassic';
import { GENRE_FORM_SEQUENCE_GUIDES } from './storyFormGuidesGenre';

export interface SequenceCraftGuide {
    title: string;
    purpose: string;
    craftMove: string;
    watchOut: string;
}

export interface FormActCraftGuide {
    actNumber: number;
    title: string;
    focus: string;
}

export interface FormSequenceGuideSpec {
    formRhythm: string;
    actGuides: FormActCraftGuide[];
    sequenceGuides: SequenceCraftGuide[];
}

export const STORY_FORM_SEQUENCE_GUIDES: Record<string, FormSequenceGuideSpec> = {
    ...CLASSIC_FORM_SEQUENCE_GUIDES,
    ...GENRE_FORM_SEQUENCE_GUIDES
};

const ROLE_FALLBACK_GUIDES: Record<FormSequenceRole, Omit<SequenceCraftGuide, 'title'>> = {
    status_quo: {
        purpose: 'Establish the lived-in world, daily competence, and key relationships before disruption arrives.',
        craftMove: 'Anchor ordinary routines and one subtle fault line so what is about to be risked feels real.',
        watchOut: 'Give normal life room to breathe rather than rushing past it in two sentences.'
    },
    inciting: {
        purpose: 'Deliver the concrete disruption that tilts the opening equilibrium and sets the story in motion.',
        craftMove: 'Aim the catalyst at what the lead cares about most and end on an urgent dilemma.',
        watchOut: 'Make the shift material and undeniable rather than a vague hint of trouble.'
    },
    lock_in: {
        purpose: 'Close off easy retreats and commit the protagonist to the central pursuit.',
        craftMove: 'Let active attempts to restore normalcy narrow options until crossing forward is an earned choice.',
        watchOut: 'Keep the lead choosing under pressure rather than drifting passively.'
    },
    midpoint: {
        purpose: 'Pivot the story through a major discovery, reversal, or shift in what is truly at stake.',
        craftMove: 'Tie external plot and personal vulnerability together so earlier details snap into a new light.',
        watchOut: 'Change the direction of the pursuit rather than repeating earlier friction.'
    },
    low_point: {
        purpose: 'Bring external opposition and the lead’s own blind spot due at once.',
        craftMove: 'Strip away safety nets and convey the cost through specific, understated losses.',
        watchOut: 'Ground the setback in prior choices rather than coincidence or despair speeches.'
    },
    climax: {
        purpose: 'Converge active threads into the decisive confrontation where character and plot resolve together.',
        craftMove: 'Make the turning choice costly and earned from earlier setups and relationships.',
        watchOut: 'Avoid last-minute coincidences or unseeded fixes; cash in what was planted.'
    },
    resolution: {
        purpose: 'Establish the transformed aftermath and let the real human cost register cleanly.',
        craftMove: 'Echo an opening routine, place, or dynamic in a changed light.',
        watchOut: 'Resist tidy summary speeches; trust concrete action and image.'
    }
};

const PLAIN_POSITIONAL_GUIDES: Array<Omit<SequenceCraftGuide, 'title'>> = [
    {
        purpose: 'Introduce the people, place, and quiet daily textures with warmth and specificity.',
        craftMove: 'Build attention through sensory detail, shared work, and lived-in atmosphere.',
        watchOut: 'Avoid inventing an artificial threat or ticking clock when the form relies on observation.'
    },
    {
        purpose: 'Deepen the opening patterns, relationships, and unspoken expectations.',
        craftMove: 'Layer small discoveries and subtle variations along the same line.',
        watchOut: 'Keep the pace unhurried and grounded rather than forcing conflict.'
    },
    {
        purpose: 'Introduce an unexpected element or perspective that gently recasts what came before.',
        craftMove: 'Create surprise through contrast and juxtaposition rather than antagonism.',
        watchOut: 'Let the turn shift how earlier details are seen without turning into melodrama.'
    },
    {
        purpose: 'Reconcile the opening world and the unexpected turn into quiet recognition.',
        craftMove: 'Allow earlier details to click together in a resonant, understated close.',
        watchOut: 'Let the contrast itself speak without over-explaining.'
    }
];

const CONFLICT_PHASE_FALLBACK: Record<'setup' | 'rising' | 'falling' | 'closing', Omit<SequenceCraftGuide, 'title'>> = {
    setup: {
        purpose: 'Ground the opening world, launch the core disruption, and commit the cast.',
        craftMove: 'Connect each early move by cause and effect so stepping forward feels earned.',
        watchOut: 'Avoid static exposition; reveal character and rules through active choices.'
    },
    rising: {
        purpose: 'Test the lead’s approach against stiffer resistance, thorny allies, and deepening subplots.',
        craftMove: 'Turn every small gain into a fresh complication that raises personal stakes.',
        watchOut: 'Avoid disconnected side-errands; keep threads pressuring each other.'
    },
    falling: {
        purpose: 'Tighten opposition pressure and accumulate costs from earlier compromises.',
        craftMove: 'Close off easy exits and bring the lead’s defensive habit directly into conflict with survival.',
        watchOut: 'Keep antagonists acting smartly on what they actually know.'
    },
    closing: {
        purpose: 'Converge threads into a decisive reckoning and settle into a transformed aftermath.',
        craftMove: 'Pay off planted setups through costly action and close on a resonant echo.',
        watchOut: 'Tie off open threads cleanly without rushing or lecturing.'
    }
};

function findBankGuideByTitle(title: string): SequenceCraftGuide | null {
    const clean = title.trim().toLowerCase();
    if (!clean) return null;
    for (const spec of Object.values(STORY_FORM_SEQUENCE_GUIDES)) {
        const hit = spec.sequenceGuides.find((g) => g.title.trim().toLowerCase() === clean);
        if (hit) return hit;
    }
    return null;
}

/** Resolves the tailored craft guide for one sequence of any bank, custom, or saved StoryForm. */
export function resolveSequenceCraftGuide(form: StoryForm, seq: FormSequence): SequenceCraftGuide {
    const spec = STORY_FORM_SEQUENCE_GUIDES[form.id];
    if (spec) {
        const byTitle = spec.sequenceGuides.find(
            (g) => g.title.trim().toLowerCase() === seq.title.trim().toLowerCase()
        );
        if (byTitle) return byTitle;
        if (
            formSequenceCount(form) === spec.sequenceGuides.length &&
            spec.sequenceGuides[seq.number - 1]
        ) {
            return spec.sequenceGuides[seq.number - 1];
        }
    }

    const crossBank = findBankGuideByTitle(seq.title);
    if (crossBank) return crossBank;

    if (form.craft === 'plain') {
        const total = Math.max(1, formSequenceCount(form));
        const ratio = (seq.number - 1) / Math.max(1, total - 1);
        const idx = Math.min(
            PLAIN_POSITIONAL_GUIDES.length - 1,
            Math.floor(ratio * PLAIN_POSITIONAL_GUIDES.length)
        );
        return { title: seq.title, ...PLAIN_POSITIONAL_GUIDES[idx] };
    }

    if (seq.role && ROLE_FALLBACK_GUIDES[seq.role]) {
        return { title: seq.title, ...ROLE_FALLBACK_GUIDES[seq.role] };
    }

    const phase = formPhaseForSequence(form, seq.number);
    return { title: seq.title, ...CONFLICT_PHASE_FALLBACK[phase] };
}

/**
 * Formats `<sequence_form_guide>` in author-guidance prose, scoped strictly to `batch` when
 * multi-batch planning is active.
 */
export function formatSequenceFormGuideXml(
    form: StoryForm,
    batch?: SequenceBatch | null
): string {
    const total = formSequenceCount(form);
    const from = batch?.from ?? 1;
    const to = batch?.to ?? total;
    const inBatch = (n: number) => n >= from && n <= to;
    const spec = STORY_FORM_SEQUENCE_GUIDES[form.id];

    const formRhythm =
        spec?.formRhythm ||
        form.planner_note ||
        form.description ||
        'Follow each sequence’s function in order, connecting every turn by cause and effect.';

    const activeActs = form.acts.filter((act) => act.sequences.some((s) => inBatch(s.number)));
    const actLines = activeActs
        .map((act) => {
            const actSpec = spec?.actGuides.find((a) => a.actNumber === act.number);
            const focus = actSpec?.focus || act.function;
            return `    <act_guide number="${act.number}" title="${escapeXml(act.title)}">${escapeXml(focus)}</act_guide>`;
        })
        .join('\n');

    const seqLines = activeActs
        .flatMap((act) =>
            act.sequences
                .filter((seq) => inBatch(seq.number))
                .map((seq) => {
                    const guide = resolveSequenceCraftGuide(form, seq);
                    return `    <sequence_guide number="${seq.number}" act="${act.number}" title="${escapeXml(seq.title)}">
      <purpose>${escapeXml(guide.purpose)}</purpose>
      <craft_move>${escapeXml(guide.craftMove)}</craft_move>
      <watch_out>${escapeXml(guide.watchOut)}</watch_out>
    </sequence_guide>`;
                })
        )
        .join('\n');

    const scopeAttr = batch ? ` scope="Sequences ${from}-${to}"` : '';
    return `<sequence_form_guide form="${escapeXml(form.name)}"${scopeAttr}>
  <form_rhythm>${escapeXml(formRhythm)}</form_rhythm>
  <act_guides>
${actLines}
  </act_guides>
  <sequence_guides>
${seqLines}
  </sequence_guides>
</sequence_form_guide>`;
}
