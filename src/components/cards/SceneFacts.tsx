/**
 * @module components/cards/SceneFacts
 * The short facts of a scene, each edited where it is read: its kind, who sees it, where it is,
 * what it changes and who is there. On the scene page and in the scene reader.
 */

import { lensLabel } from '@/config';
import { SCENE_LABELS } from '@/config/storyFieldLabels';
import { Plus, X } from '@/components/icons';
import { parseValueShiftInput } from '@/domain/story';
import { ChoiceBar } from '../common/ChoiceBar';
import { InlineChoiceField } from '../common/InlineChoiceField';
import { SceneLensSelect } from './SceneLensSelect';
import {
    SCENE_FIELD_UNSET,
    SCENE_TYPE_OPTIONS,
    isProactiveScene,
    sceneCastNames,
    valueShiftLabel
} from './sceneReaderParts';
import type { SceneRowData } from './SceneRow';

export interface SceneFactsProps {
    scene: SceneRowData;
    /** The cast of the story, to pick from. */
    people?: string[];
    allNarrativeModes?: Record<string, unknown>;
    enableNarrativeLenses?: boolean;
    /** Without it the facts are read-only. */
    onPatch?: (patch: Record<string, unknown>) => void;
    /** Two facts to a row where the page is wide. */
    isWide?: boolean;
    className?: string;
}

const LABEL = 'text-xs font-semibold text-ink-500 self-start pt-3.5 lg:pt-2';
// A row is a full touch target on a phone or tablet; on a wide screen the list sits closer.
const VALUE = 'text-sm text-ink-900 min-w-0 flex flex-wrap items-center min-h-11 lg:min-h-8';

const isSame = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

export function SceneFacts(props: SceneFactsProps) {
    const { scene, people = [], allNarrativeModes = {}, enableNarrativeLenses = false, onPatch } = props;
    const cast = sceneCastNames(scene);
    const others = people.filter((name) => !cast.some((present) => isSame(present, name)));
    const type = isProactiveScene(scene) ? 'PROACTIVE' : 'REACTIVE';
    const { start_state: before, end_state: after } = parseValueShiftInput(scene.value_shift);

    const short = (
        label: string,
        value: string,
        save: (value: string) => Record<string, unknown>,
        options?: string[]
    ) => (
        <>
            <dt className={LABEL}>{label}</dt>
            <dd className={VALUE}>
                {onPatch ? (
                    <InlineChoiceField
                        label={label}
                        value={value}
                        placeholder={SCENE_FIELD_UNSET}
                        allowEmpty
                        options={options?.map((option) => ({ value: option, label: option }))}
                        onCommit={(next) => onPatch(save(next))}
                    />
                ) : (
                    value || SCENE_FIELD_UNSET
                )}
            </dd>
        </>
    );

    return (
        <dl
            className={`grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 items-center ${
                props.isWide ? 'lg:grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)]' : ''
            } ${props.className || ''}`}
        >
            <dt className={LABEL}>{SCENE_LABELS.scene_type}</dt>
            <dd className={VALUE}>
                {onPatch ? (
                    <ChoiceBar
                        name={SCENE_LABELS.scene_type}
                        size="sm"
                        value={type}
                        options={SCENE_TYPE_OPTIONS}
                        onChange={(scene_type) => onPatch({ scene_type })}
                    />
                ) : (
                    SCENE_TYPE_OPTIONS.find((option) => option.value === type)?.label
                )}
            </dd>
            {short(
                SCENE_LABELS.pov_character,
                scene.pov_character || '',
                (value) => ({ pov_character: value }),
                [...cast, ...others]
            )}
            {short(SCENE_LABELS.setting, scene.setting || '', (value) => ({ setting: value }))}
            {short(SCENE_LABELS.transition_jump, scene.transition_jump || '', (value) => ({
                transition_jump: value
            }))}
            <dt className={LABEL}>{SCENE_LABELS.value_shift}</dt>
            <dd className={`${VALUE} gap-x-1.5`}>
                {onPatch ? (
                    <>
                        <InlineChoiceField
                            label="Before"
                            value={before}
                            placeholder="Before"
                            allowEmpty
                            onCommit={(value) =>
                                onPatch({ value_shift: { start_state: value, end_state: after } })
                            }
                        />
                        <span aria-hidden="true" className="text-ink-500">
                            →
                        </span>
                        <InlineChoiceField
                            label="After"
                            value={after}
                            placeholder="After"
                            allowEmpty
                            onCommit={(value) =>
                                onPatch({ value_shift: { start_state: before, end_state: value } })
                            }
                        />
                    </>
                ) : (
                    valueShiftLabel(scene.value_shift) || SCENE_FIELD_UNSET
                )}
            </dd>
            {Object.keys(allNarrativeModes).length > 0 && (
                <>
                    <dt className={LABEL}>{SCENE_LABELS.dominant_narrative_mode}</dt>
                    <dd className={`${VALUE} gap-1.5`}>
                        {onPatch ? (
                            <SceneLensSelect
                                value={scene.dominant_narrative_mode}
                                modes={allNarrativeModes}
                                enabled={enableNarrativeLenses}
                                onChange={(mode) => onPatch({ dominant_narrative_mode: mode })}
                            />
                        ) : (
                            lensLabel(scene.dominant_narrative_mode || 'BASELINE_NEUTRAL')
                        )}
                    </dd>
                </>
            )}
            {/* Under their label, where the column is too narrow for two names side by side. */}
            <dt className={`${LABEL} ${props.isWide ? 'max-lg:col-span-2' : 'col-span-2'}`}>
                {SCENE_LABELS.characters_present}
            </dt>
            <dd
                className={`${VALUE} gap-1.5 ${
                    props.isWide ? 'max-lg:col-span-2 lg:col-span-3' : 'col-span-2'
                }`}
            >
                {onPatch ? (
                    <>
                        {cast.map((name) => (
                            <span
                                key={name}
                                className="inline-flex items-center max-w-full min-w-0 rounded-full border border-edge-strong bg-surface pl-3 text-sm"
                            >
                                <span className="min-w-0 break-words">{name}</span>
                                <button
                                    type="button"
                                    aria-label={`Take ${name} out of the scene`}
                                    title={`Take ${name} out of the scene`}
                                    onClick={() =>
                                        onPatch({
                                            characters_present: cast.filter((other) => other !== name)
                                        })
                                    }
                                    className="shrink-0 w-11 h-11 lg:w-8 lg:h-7 flex items-center justify-center rounded-full text-ink-500 hover:text-blush-700 cursor-pointer transition-colors"
                                >
                                    <X size={12} aria-hidden="true" />
                                </button>
                            </span>
                        ))}
                        <InlineChoiceField
                            label="Add someone to the scene"
                            value=""
                            placeholder="Name"
                            options={others.map((name) => ({ value: name, label: name }))}
                            onCommit={(name) =>
                                cast.some((present) => isSame(present, name)) ||
                                onPatch({ characters_present: [...cast, name] })
                            }
                            renderResting={(add) => (
                                <button
                                    type="button"
                                    aria-label="Add someone to the scene"
                                    onClick={add}
                                    className="min-h-11 lg:min-h-8 px-3 rounded-full border border-edge-strong bg-surface hover:bg-lift text-xs font-semibold text-ink-700 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                                >
                                    <Plus size={12} aria-hidden="true" className="shrink-0 text-ink-500" />
                                    Add
                                </button>
                            )}
                        />
                    </>
                ) : (
                    cast.join(', ') || SCENE_FIELD_UNSET
                )}
            </dd>
        </dl>
    );
}
