/**
 * @module components/cards/SceneRowStatusBadges
 * Trailing status badges: prose staleness, user-edited, bridge scene, title edit, mode, sequence position, value shift.
 */

import { EditButton } from '../common/EditButton';
import { InlineChoiceField } from '../common/InlineChoiceField';
import type { SceneRowProps } from './SceneRow';

type SceneRowStatusBadgesProps = Pick<
    SceneRowProps,
    | 'scene'
    | 'proseStale'
    | 'openEditModal'
> & {
    isStructure: boolean;
    isProactive: boolean;
    vsLabel: string;
    castList: string[];
    applyPatch: (patch: Record<string, unknown>, toastMsg?: string) => void;
    openFieldEdit: (
        label: string,
        currentVal: string | undefined,
        buildPatch: (val: string) => Record<string, unknown>
    ) => void;
};

export function SceneRowStatusBadges({
    scene: s,
    proseStale,
    openEditModal,
    isStructure,
    isProactive,
    vsLabel,
    castList,
    applyPatch,
    openFieldEdit,
}: SceneRowStatusBadgesProps) {
    return (
        <>
                            {proseStale && (
                                <span
                                    title={proseStale.reason}
                                    className="text-xs font-bold px-2.5 py-0.5 rounded-full border bg-tangerine-tint text-tangerine-800 border-tangerine-edge"
                                >
                                    Prose out of date
                                </span>
                            )}
                            {s.user_edited && (
                                <span
                                    className="text-[0.6875rem] font-bold font-mono uppercase px-2 py-0.5 rounded-full border bg-gold-tint/50 text-gold-ink border-gold-edge"
                                    title="Manually edited by user — protected from Continuity Bridge overwrites"
                                >
                                    Edited
                                </span>
                            )}
                            {s.is_bridge_scene && (
                                <span className="text-[0.6875rem] font-bold font-mono uppercase px-2 py-0.5 rounded-full border bg-plum-tint/40 text-plum-800 border-plum-edge">
                                    Bridge
                                </span>
                            )}
                            <button
                                type="button"
                                onClick={() =>
                                    applyPatch(
                                        { scene_type: isProactive ? 'REACTIVE' : 'PROACTIVE' },
                                        `Scene type set to ${isProactive ? 'REACTIVE' : 'PROACTIVE'}`
                                    )
                                }
                                className={`text-xs font-bold uppercase px-2.5 py-0.5 cursor-pointer transition-opacity hover:opacity-80 ${
                                    isStructure
                                        ? 'rounded-md border font-mono'
                                        : 'rounded-full border'
                                } ${
                                    isProactive
                                        ? 'bg-sage-tint border-sage-edge text-sage-800'
                                        : 'bg-ember-tint border-ember-edge text-ember-800'
                                }`}
                                title="Click to toggle Proactive / Reactive scene type"
                            >
                                {isProactive
                                    ? isStructure
                                        ? 'Proactive Scene (Action)'
                                        : 'Proactive Scene'
                                    : isStructure
                                      ? 'Reactive Sequel (Reflection)'
                                      : 'Reactive Sequel'}
                            </button>
                            <span className="inline-flex items-center gap-1 max-w-full min-w-0 text-xs font-medium text-ink-700 bg-mist-100 border border-edge-strong px-2 py-0.5 rounded-md font-mono">
                                <span className="shrink-0">POV:</span>
                                {openEditModal ? (
                                    <InlineChoiceField
                                        label="POV character"
                                        value={s.pov_character || ''}
                                        placeholder="Unset"
                                        allowEmpty
                                        options={castList.map((name) => ({
                                            value: name,
                                            label: name
                                        }))}
                                        onCommit={(val) =>
                                            applyPatch(
                                                { pov_character: val },
                                                'Updated POV Character'
                                            )
                                        }
                                    />
                                ) : (
                                    <span>{s.pov_character || 'Unset'}</span>
                                )}
                            </span>
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-700 bg-mist-100 border border-edge-strong px-2 py-0.5 rounded-md font-mono max-w-[16.25rem]">
                                <span>Setting:</span>
                                {openEditModal ? (
                                    <InlineChoiceField
                                        label="Setting"
                                        value={s.setting || ''}
                                        placeholder="Unset"
                                        allowEmpty
                                        onCommit={(val) =>
                                            applyPatch({ setting: val }, 'Updated Setting')
                                        }
                                        className="[&>span]:truncate"
                                    />
                                ) : (
                                    <span className="truncate">{s.setting || 'Unset'}</span>
                                )}
                            </span>
                            {vsLabel && (
                                <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-700 bg-mist-100 border border-edge-strong px-2 py-0.5 rounded-md font-mono">
                                    <span>Shift: {vsLabel}</span>
                                </span>
                            )}
                            {(s.transition_jump || openEditModal) && (
                                <span
                                    className={
                                        isStructure
                                            ? 'inline-flex items-center gap-1 text-xs font-medium text-ink-600 bg-mist-100 border border-edge-strong px-2 py-0.5 rounded-md font-mono'
                                            : 'inline-flex items-center gap-1 text-xs font-medium text-ink-600 bg-mist-100 border border-edge-strong px-2.5 py-0.5 rounded-full font-mono'
                                    }
                                >
                                    <span>Jump: {s.transition_jump || 'Unset'}</span>
                                    {openEditModal && (
                                        <EditButton
                                            title="Transition Jump"
                                            value={s.transition_jump}
                                            onSave={() =>
                                                openFieldEdit(
                                                    'Transition Jump',
                                                    s.transition_jump,
                                                    (val) => ({ transition_jump: val })
                                                )
                                            }
                                        />
                                    )}
                                </span>
                            )}
        </>
    );
}
