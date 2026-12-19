/**
 * @module views/writer/WriterSceneBento
 * Director card row 3: symmetrical 6-cell bento grid for narrative modes, cast, and scene metadata.
 */

import { ChevronRight, InlineChoiceField, Shuffle, X } from '@/components';
import { groupNarrativeModesForSelect, resolveNarrativeModeId } from '@/config';
import { isSerializationPlaceholder } from '@/utils';
import type { WriterSceneRecord, WriterViewProps } from './writerTypes';

type WriterSceneBentoProps = Pick<
    WriterViewProps,
    | 'story'
    | 'allNarrativeModes'
    | 'enableNarrativeLenses'
    | 'setEnableNarrativeLenses'
    | 'updateSceneBlueprint'
    | 'openEditModal'
    | 'showToast'
> & {
    currentScene: WriterSceneRecord;
    presentCharList: string[];
    selectedSequence: number;
    selectedScene: number;
};

export function WriterSceneBento({
    story,
    allNarrativeModes,
    enableNarrativeLenses,
    setEnableNarrativeLenses,
    updateSceneBlueprint,
    openEditModal,
    showToast,
    currentScene,
    presentCharList,
    selectedSequence,
    selectedScene,
}: WriterSceneBentoProps) {
    const castChoices = (story.cast || []).flatMap((c) => (c.name ? [{ value: c.name, label: c.name }] : []));
    const isProactiveScene =
        String(currentScene.scene_type).toLowerCase().includes('proactive') ||
        currentScene.scene_type === 'scene';
    const availableCastToAdd = (story.cast || [])
        .map((c) => c?.name)
        .filter(
            (name): name is string =>
                Boolean(name) && !presentCharList.some((pc) => pc.toLowerCase() === name.toLowerCase())
        );


    return (
        <>
                {/* Row 3: Symmetrical 6-Cell Bento Metadata Grid (Dotless Scene Type + Compact Cast Height) */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-3.5">
                    {/* Cell 1: Scene Type (Dotless Toggle) */}
                    <div className="bg-inset border border-edge-strong rounded-xl px-2.5 py-1.5 min-h-[2.875rem] flex flex-col justify-between min-w-0">
                        <span className="text-[0.59375rem] font-mono font-bold uppercase tracking-wider text-ink-400">
                            Scene Type
                        </span>
                        <button
                            type="button"
                            onClick={() => {
                                const nextType = isProactiveScene ? 'REACTIVE' : 'PROACTIVE';
                                updateSceneBlueprint(selectedSequence, selectedScene, { scene_type: nextType });
                                showToast(`Scene type set to ${nextType}`, 'info');
                            }}
                            className={`w-full text-left text-xs font-bold flex items-center justify-between gap-1 pt-0.5 cursor-pointer truncate ${
                                isProactiveScene ? 'text-sage-700' : 'text-ember-700'
                            }`}
                            title="Click to toggle Proactive Action / Reactive Sequel"
                        >
                            <span className="truncate">
                                {isProactiveScene ? 'Proactive (Action)' : 'Reactive (Sequel)'}
                            </span>
                            <Shuffle size={11} className="w-3 h-3 opacity-60 shrink-0" />
                        </button>
                    </div>

                    {/* Cell 2: POV Character (Unified Selector) */}
                    <div className="bg-inset border border-edge-strong rounded-xl px-2.5 py-1.5 min-h-[2.875rem] flex flex-col justify-between min-w-0">
                        <span className="text-[0.59375rem] font-mono font-bold uppercase tracking-wider text-ink-400">
                            POV Character
                        </span>
                        <InlineChoiceField
                            label="POV character"
                            value={currentScene.pov_character || ''}
                            placeholder="Unset"
                            allowEmpty
                            options={castChoices}
                            onCommit={(val) =>
                                updateSceneBlueprint(selectedSequence, selectedScene, { pov_character: val })
                            }
                            className="text-ink-900 font-semibold text-xs"
                        />
                    </div>

                    {/* Cell 3: Narrative Lens + Active Toggle */}
                    <div
                        className={`bg-inset border rounded-xl px-2.5 py-1.5 min-h-[2.875rem] flex flex-col justify-between min-w-0 transition-opacity ${
                            enableNarrativeLenses ? 'border-edge-strong' : 'border-dashed border-edge-300 opacity-80'
                        }`}
                    >
                        <div className="flex items-center justify-between gap-1">
                            <span className="text-[0.59375rem] font-mono font-bold uppercase tracking-wider text-ink-400 truncate">
                                Lens
                            </span>
                            <button
                                type="button"
                                onClick={() => {
                                    const nextVal = !enableNarrativeLenses;
                                    setEnableNarrativeLenses(nextVal);
                                    showToast(
                                        nextVal
                                            ? 'Narrative lenses enabled.'
                                            : 'Narrative lenses disabled for text generation.',
                                        nextVal ? 'success' : 'info'
                                    );
                                }}
                                className={`shrink-0 text-[0.5625rem] uppercase font-mono px-1.5 py-0 rounded font-bold cursor-pointer border ${
                                    enableNarrativeLenses
                                        ? 'bg-gold-tint border-gold-edge text-gold-ink'
                                        : 'bg-mist-200 border-edge text-ink-500'
                                }`}
                                title={
                                    enableNarrativeLenses
                                        ? 'Lenses active. Click to disable.'
                                        : 'Lenses off. Click to enable.'
                                }
                            >
                                {enableNarrativeLenses ? 'Active' : 'Off'}
                            </button>
                        </div>
                        {(() => {
                            const resolvedLens = resolveNarrativeModeId(
                                currentScene.dominant_narrative_mode || 'BASELINE_NEUTRAL',
                                allNarrativeModes
                            );
                            const activeModeMeta = allNarrativeModes[resolvedLens] as
                                | { context?: string }
                                | undefined;
                            const { grouped, uncategorized, hasCategories } =
                                groupNarrativeModesForSelect(allNarrativeModes);
                            const hasMissingCurrent =
                                Boolean(resolvedLens) &&
                                !Object.prototype.hasOwnProperty.call(allNarrativeModes, resolvedLens);
                            return (
                                <select
                                    value={resolvedLens}
                                    title={activeModeMeta?.context || undefined}
                                    onChange={(e) => {
                                        updateSceneBlueprint(selectedSequence, selectedScene, {
                                            dominant_narrative_mode: e.target.value
                                        });
                                        showToast(`Scene lens set to ${e.target.value}`, 'info');
                                    }}
                                    className="w-full bg-transparent text-ink-900 font-semibold text-xs outline-none cursor-pointer pt-0.5 truncate"
                                >
                                    {hasMissingCurrent && (
                                        <option value={resolvedLens} className="bg-surface text-ink-900">
                                            {resolvedLens.replace(/_/g, ' ')}
                                        </option>
                                    )}
                                    {hasCategories ? (
                                        <>
                                            {grouped.map((grp) => (
                                                <optgroup
                                                    key={grp.category}
                                                    label={grp.category}
                                                    className="bg-surface text-ink-500"
                                                >
                                                    {grp.keys.map((modeKey) => (
                                                        <option
                                                            key={modeKey}
                                                            value={modeKey}
                                                            className="bg-surface text-ink-900"
                                                        >
                                                            {modeKey.replace(/_/g, ' ')}
                                                        </option>
                                                    ))}
                                                </optgroup>
                                            ))}
                                            {uncategorized.length > 0 && (
                                                <optgroup
                                                    label="Custom Modes"
                                                    className="bg-surface text-ink-500"
                                                >
                                                    {uncategorized.map((modeKey) => (
                                                        <option
                                                            key={modeKey}
                                                            value={modeKey}
                                                            className="bg-surface text-ink-900"
                                                        >
                                                            {modeKey.replace(/_/g, ' ')}
                                                        </option>
                                                    ))}
                                                </optgroup>
                                            )}
                                        </>
                                    ) : (
                                        Object.keys(allNarrativeModes).map((modeKey) => (
                                            <option key={modeKey} value={modeKey} className="bg-surface text-ink-900">
                                                {modeKey.replace(/_/g, ' ')}
                                            </option>
                                        ))
                                    )}
                                </select>
                            );
                        })()}
                    </div>

                    {/* Cell 4: Transition Jump */}
                    <div className="bg-inset border border-edge-strong rounded-xl px-2.5 py-1.5 min-h-[2.875rem] flex flex-col justify-between min-w-0">
                        <span className="text-[0.59375rem] font-mono font-bold uppercase tracking-wider text-ink-400">
                            Transition Jump
                        </span>
                        <button
                            type="button"
                            onClick={() =>
                                openEditModal('Transition Jump', currentScene.transition_jump || '', (val) =>
                                    updateSceneBlueprint(selectedSequence, selectedScene, { transition_jump: val })
                                )
                            }
                            className="w-full text-left flex items-center justify-between gap-1 text-xs font-medium pt-0.5 cursor-pointer min-w-0"
                            title={currentScene.transition_jump || 'Edit Transition Jump'}
                        >
                            <span
                                className={`truncate ${
                                    currentScene.transition_jump ? 'text-ink-900 font-semibold' : 'text-ink-400'
                                }`}
                            >
                                {currentScene.transition_jump || 'Unset'}
                            </span>
                            <ChevronRight size={12} className="w-3.5 h-3.5 text-ink-400 shrink-0" />
                        </button>
                    </div>

                    {/* Cell 5: Stage Setting */}
                    <div className="col-span-2 bg-inset border border-edge-strong rounded-xl px-2.5 py-1.5 min-h-[2.875rem] flex flex-col justify-between min-w-0">
                        <span className="text-[0.59375rem] font-mono font-bold uppercase tracking-wider text-ink-400">
                            Stage Setting
                        </span>
                        <InlineChoiceField
                            label="Stage setting"
                            value={currentScene.setting || ''}
                            placeholder="Unset"
                            allowEmpty
                            onCommit={(val) =>
                                updateSceneBlueprint(selectedSequence, selectedScene, { setting: val })
                            }
                            className={`text-xs font-medium [&>span]:truncate ${
                                currentScene.setting ? 'text-ink-900' : 'text-ink-400'
                            }`}
                        />
                    </div>

                    {/* Cell 6: Cast Present (Compact height & non-stretching inline + Add) */}
                    <div className="col-span-2 bg-inset border border-edge-strong rounded-xl px-2.5 py-1.5 min-h-[2.875rem] flex flex-col justify-between min-w-0">
                        <span className="text-[0.59375rem] font-mono font-bold uppercase tracking-wider text-ink-400">
                            Cast Present ({presentCharList.length})
                        </span>
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            {presentCharList.map((charName, cIdx) => (
                                <span
                                    key={cIdx}
                                    className="inline-flex items-center gap-1 text-[0.6875rem] leading-[1.125rem] bg-surface border border-edge-strong text-ink-900 px-2 py-0 rounded-full font-semibold"
                                >
                                    <span>{charName}</span>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const nextList = presentCharList.filter((_, i) => i !== cIdx);
                                            updateSceneBlueprint(selectedSequence, selectedScene, {
                                                characters_present: [...nextList]
                                            });
                                        }}
                                        className="text-ink-400 hover:text-blush-600 transition-colors cursor-pointer"
                                        title={`Remove ${charName} from scene`}
                                    >
                                        <X size={10} className="w-2.5 h-2.5" />
                                    </button>
                                </span>
                            ))}
                            <select
                                value=""
                                onChange={(e) => {
                                    const chosen = e.target.value;
                                    if (!chosen) return;
                                    if (chosen === '__CUSTOM__') {
                                        openEditModal('Add Character to Scene', '', (val) => {
                                            const added = String(val || '')
                                                .split(/[,;\n]+/)
                                                .map((x) => x.trim())
                                                .filter((x) => x && !isSerializationPlaceholder(x));
                                            if (added.length > 0) {
                                                const nextList = [
                                                    ...presentCharList,
                                                    ...added.filter(
                                                        (n) =>
                                                            !presentCharList.some(
                                                                (pc) => pc.toLowerCase() === n.toLowerCase()
                                                            )
                                                    )
                                                ];
                                                updateSceneBlueprint(selectedSequence, selectedScene, {
                                                    characters_present: [...nextList]
                                                });
                                            }
                                        });
                                    } else {
                                        const nextList = [...presentCharList, chosen];
                                        updateSceneBlueprint(selectedSequence, selectedScene, {
                                            characters_present: [...nextList]
                                        });
                                    }
                                }}
                                className="w-auto max-w-[6.25rem] shrink-0 text-[0.65625rem] leading-[1.125rem] font-mono font-semibold bg-transparent hover:bg-wash border border-dashed border-gold-edge text-gold-ink rounded-full px-2 py-0 outline-none cursor-pointer"
                                title="Add character present in scene"
                            >
                                <option value="">+ Add</option>
                                {availableCastToAdd.map((cn, idx) => (
                                    <option key={idx} value={cn} className="bg-surface text-ink-900">
                                        {cn}
                                    </option>
                                ))}
                                <option value="__CUSTOM__" className="bg-surface text-gold-ink">
                                    Custom character name...
                                </option>
                            </select>
                        </div>
                    </div>
                </div>
        </>
    );
}
