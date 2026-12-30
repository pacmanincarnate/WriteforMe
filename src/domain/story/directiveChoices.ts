/**
 * @module domain/story/directiveChoices
 * What a requested change can be aimed at, as lists to pick from: scenes by number and title,
 * the cast, threads, secrets, topics of the world and what people can know.
 */

import type { Story } from '@/types';
import type { DirectiveField } from './directiveFields';
import { actForSequence } from './storySequenceReindex';
import { formOf } from './form';
import { actHeading, sequenceHeading } from './partTitles';

type Rec = Record<string, unknown>;
type ChoiceStory = Partial<Story> & Record<string, unknown>;

export interface DirectiveChoice {
    value: string;
    label: string;
}

const items = (value: unknown): Rec[] => (Array.isArray(value) ? (value as Rec[]) : []);
const str = (value: unknown): string => String(value ?? '').trim();
const sequenceName = (seq: Rec, idx: number): string => sequenceHeading(str(seq.number) || idx + 1, seq.title);

export function actChoices(story: ChoiceStory): DirectiveChoice[] {
    return items(story.acts).map((act, idx) => ({ value: String(idx), label: actHeading(str(act.number) || idx + 1, act.title) }));
}

export function sequenceChoices(story: ChoiceStory): DirectiveChoice[] {
    return items(story.sequences).map((seq, idx) => ({ value: String(idx), label: sequenceName(seq, idx) }));
}

/** Scenes under their sequence. A value is "sequence-scene", counted from 0. */
export function sceneChoices(story: ChoiceStory): Array<{ label: string; scenes: DirectiveChoice[] }> {
    return sequenceChoices(story)
        .map((seq) => ({
            label: seq.label,
            scenes: items((story.scenes as Rec | undefined)?.[seq.value]).map((scene, idx) => ({
                value: `${seq.value}-${idx}`,
                label: `${str(scene.number) || `${Number(seq.value) + 1}.${idx + 1}`}${str(scene.title) ? ` · ${str(scene.title)}` : ''}`
            }))
        }))
        .filter((group) => group.scenes.length > 0);
}

/** The places a new scene can take in a sequence, or a moved one among the others. */
export function scenePlaceChoices(story: ChoiceStory, seqIdx: number, movedIdx: number | null): DirectiveChoice[] {
    const scenes = items((story.scenes as Rec | undefined)?.[String(seqIdx)]).filter((_scene, idx) => idx !== movedIdx);
    return [
        { value: '0', label: 'First in the sequence' },
        ...scenes.map((scene, idx) => ({
            value: String(idx + 1),
            label: `After ${str(scene.number) || idx + 1}${str(scene.title) ? ` · ${str(scene.title)}` : ''}`
        }))
    ];
}

/** The places a new sequence can take inside its act, counted over the whole story. */
export function sequencePlaceChoices(story: ChoiceStory, actIdx: number): DirectiveChoice[] {
    const sequences = items(story.sequences);
    const actOf = (seq: Rec, idx: number): number => Number(seq.parent_act || actForSequence(idx + 1, formOf(story)));
    const start = sequences.filter((seq, idx) => actOf(seq, idx) < actIdx + 1).length;
    const inAct = sequences.filter((seq, idx) => actOf(seq, idx) === actIdx + 1);
    return [
        { value: String(start), label: 'First in the act' },
        ...inAct.map((seq, idx) => ({ value: String(start + idx + 1), label: `After ${sequenceName(seq, start + idx)}` }))
    ];
}

/** What a field that picks something from the story can be set to. */
export function storyChoices(kind: DirectiveField['kind'], story: ChoiceStory): DirectiveChoice[] {
    switch (kind) {
        case 'name':
            return items(story.cast).map((c) => ({ value: str(c.name), label: str(c.name) }));
        case 'castMember':
            return items(story.cast).map((c) => ({ value: str(c.id) || str(c.name), label: str(c.name) }));
        case 'thread':
            return items(story.threads).map((t) => ({ value: str(t.id), label: str(t.name) || str(t.id) }));
        case 'secret':
            return items(story.secret_vault).map((s) => ({ value: str(s.id), label: str(s.title) || str(s.id) }));
        case 'topic': {
            const canon = items((story.memory as unknown as Rec | undefined)?.canon_entries).filter((e) => e.status === 'active');
            return (canon.length ? canon : items(story.lore)).map((e) => ({ value: str(e.topic), label: str(e.topic) }));
        }
        case 'claim': {
            const claims = ((story.epistemic_graph as Rec | undefined)?.propositions || {}) as Record<string, Rec>;
            return Object.entries(claims).map(([id, claim]) => ({ value: id, label: str(claim.claim_text) || id }));
        }
        default:
            return [];
    }
}
