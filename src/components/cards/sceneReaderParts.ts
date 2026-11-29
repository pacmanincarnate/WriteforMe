/**
 * @module components/cards/sceneReaderParts
 * What the scene reader shows, in reading order. Each part is one field of the scene's plan, so
 * the reader can offer to edit exactly that field. Labels are the ones the scene card uses.
 */

import { parseValueShiftInput } from '@/domain/story';
import { isSerializationPlaceholder } from '@/utils';
import type { SceneRowData } from './SceneRow';

export interface SceneReaderPart {
    id: string;
    label: string;
    text: string;
    /** The change saving `value` makes to the scene. Without one the part is read-only. */
    patch?: (value: string) => Record<string, unknown>;
}

export const SCENE_TYPE_OPTIONS = [
    { value: 'PROACTIVE', label: 'Proactive Scene' },
    { value: 'REACTIVE', label: 'Reactive Sequel' }
];

export function isProactiveScene(scene: SceneRowData): boolean {
    return (
        String(scene.scene_type || '')
            .toLowerCase()
            .includes('proactive') || scene.scene_type === 'scene'
    );
}

/** "Calm ➔ Panic", or whichever half is set. */
export function valueShiftLabel(raw: unknown): string {
    const { start_state: start, end_state: end } = parseValueShiftInput(raw);
    return start && end ? `${start} ➔ ${end}` : start || end || '';
}

/** The names on a scene, whether it stores them as a list, objects or one comma-separated line. */
export function sceneCastNames(scene: SceneRowData): string[] {
    const clean = (raw: unknown): string[] => {
        const names = Array.isArray(raw)
            ? raw.map((n) =>
                  typeof n === 'string'
                      ? n
                      : String((n as { name?: unknown } | null)?.name || n || '')
              )
            : typeof raw === 'string'
              ? raw.split(/[,;\n]+/).map((n) => n.trim().replace(/^-\s*/, ''))
              : [];
        return names
            .map((n) => n.trim())
            .filter((n) => Boolean(n) && !isSerializationPlaceholder(n));
    };
    const present = clean(scene.characters_present);
    return present.length > 0 ? present : clean(scene.cast_names);
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** What a field with nothing in it reads, on the card and in the reader. */
export const SCENE_FIELD_UNSET = 'Unset';

/**
 * The long texts of a scene. Empty ones are left out, unless `editable`: then every text that
 * can be written is listed, so it can be filled in from the reader.
 */
export function sceneReaderParts(scene: SceneRowData, editable = false): SceneReaderPart[] {
    const causality = scene.causality;
    const parts: SceneReaderPart[] = [
        {
            id: 'scene_events',
            label: 'Scene Events',
            text: text(scene.scene_events),
            patch: (value) => ({ scene_events: value })
        },
        {
            id: 'objective',
            label: 'Objective',
            text: text(scene.objective) || text(scene.goal),
            patch: (value) => ({ objective: value, goal: value })
        },
        {
            id: 'surface_activity',
            label: 'Activity',
            text: text(scene.surface_activity),
            patch: (value) => ({ surface_activity: value })
        },
        {
            id: 'the_hinge_moment',
            label: 'Hinge Moment',
            text: text(scene.the_hinge_moment),
            patch: (value) => ({ the_hinge_moment: value })
        },
        {
            id: 'transition_jump',
            label: 'Jump',
            text: text(scene.transition_jump),
            patch: (value) => ({ transition_jump: value })
        },
        {
            id: 'causality',
            label: causality?.interaction_type
                ? `Causality (${causality.interaction_type})`
                : 'Causality',
            text: text(causality?.justification) || text(causality?.rationale)
        }
    ];
    return parts.filter((part) => part.text || (editable && part.patch));
}
