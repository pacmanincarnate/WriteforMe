/**
 * @module views/writer/BlueprintEditCoreTabs
 * Edit-mode core tabs: scene metadata strip plus the Narrative, Hearts, and Atmosphere editors.
 */

import type { SceneBlueprintDraft, WriterBlueprintPaneProps } from './writerTypes';

type BlueprintEditCoreTabsProps = Pick<
    WriterBlueprintPaneProps,
    | 'allModalityNames'
    | 'blueprintActiveTab'
    | 'setSceneBlueprintDraft'
> & {
    sceneBlueprintDraft: SceneBlueprintDraft;
};

export function BlueprintEditCoreTabs({
    allModalityNames,
    blueprintActiveTab,
    sceneBlueprintDraft,
    setSceneBlueprintDraft,
}: BlueprintEditCoreTabsProps) {
    return (
        <>
                        {/* Edit Mode: Core Metadata Strip */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pb-4 border-b border-edge-soft">
                            <div className="space-y-1">
                                <label className="text-[0.6875rem] font-mono font-bold uppercase text-ink-500">Title</label>
                                <input
                                    type="text"
                                    value={sceneBlueprintDraft.title}
                                    onChange={(e) =>
                                        setSceneBlueprintDraft((prev) =>
                                            prev ? { ...prev, title: e.target.value } : prev
                                        )
                                    }
                                    className="w-full bg-inset border border-edge-strong rounded-xl px-3 py-2 text-sm text-ink-900 focus:border-gold outline-none"
                                />
                            </div>
                            <div className="space-y-1">
                                <label className="text-[0.6875rem] font-mono font-bold uppercase text-ink-500">
                                    POV Character
                                </label>
                                <input
                                    type="text"
                                    value={sceneBlueprintDraft.pov_character}
                                    onChange={(e) =>
                                        setSceneBlueprintDraft((prev) =>
                                            prev ? { ...prev, pov_character: e.target.value } : prev
                                        )
                                    }
                                    className="w-full bg-inset border border-edge-strong rounded-xl px-3 py-2 text-sm text-ink-900 focus:border-gold outline-none"
                                    placeholder="POV Character"
                                />
                            </div>
                            <div className="space-y-1">
                                <label className="text-[0.6875rem] font-mono font-bold uppercase text-ink-500">
                                    Setting
                                </label>
                                <input
                                    type="text"
                                    value={sceneBlueprintDraft.setting}
                                    onChange={(e) =>
                                        setSceneBlueprintDraft((prev) =>
                                            prev ? { ...prev, setting: e.target.value } : prev
                                        )
                                    }
                                    className="w-full bg-inset border border-edge-strong rounded-xl px-3 py-2 text-sm text-ink-900 focus:border-gold outline-none"
                                    placeholder="Physical location and time"
                                />
                            </div>
                            <div className="space-y-1">
                                <label className="text-[0.6875rem] font-mono font-bold uppercase text-ink-500">
                                    Opening Bridge
                                </label>
                                <input
                                    type="text"
                                    value={sceneBlueprintDraft.transition_jump}
                                    onChange={(e) =>
                                        setSceneBlueprintDraft((prev) =>
                                            prev ? { ...prev, transition_jump: e.target.value } : prev
                                        )
                                    }
                                    className="w-full bg-inset border border-edge-strong rounded-xl px-3 py-2 text-sm text-ink-900 focus:border-gold outline-none"
                                    placeholder="Immediate continuation / transit..."
                                />
                            </div>
                        </div>

                        {blueprintActiveTab === 'narrative' && (
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                <div className="space-y-1.5 lg:col-span-2">
                                    <label className="text-xs font-mono font-bold uppercase text-ink-600">
                                        Objective / Dramatic Goal
                                    </label>
                                    <textarea
                                        value={sceneBlueprintDraft.objective}
                                        onChange={(e) =>
                                            setSceneBlueprintDraft((prev) =>
                                                prev ? { ...prev, objective: e.target.value } : prev
                                            )
                                        }
                                        rows={2}
                                        className="w-full bg-inset border border-edge-strong rounded-xl p-3 text-sm text-ink-900 focus:border-gold outline-none font-serif"
                                        placeholder="What the POV character is trying to achieve or decide in this scene..."
                                    />
                                </div>
                                <div className="space-y-1.5 lg:col-span-2">
                                    <label className="text-xs font-mono font-bold uppercase text-ink-600">
                                        Scene Events & Plot Points
                                    </label>
                                    <textarea
                                        value={sceneBlueprintDraft.scene_events}
                                        onChange={(e) =>
                                            setSceneBlueprintDraft((prev) =>
                                                prev ? { ...prev, scene_events: e.target.value } : prev
                                            )
                                        }
                                        rows={5}
                                        className="w-full bg-inset border border-edge-strong rounded-xl p-3 text-sm text-ink-900 focus:border-gold outline-none font-serif leading-relaxed"
                                        placeholder="Concrete chronological plot events and dramatized beats..."
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-xs font-mono font-bold uppercase text-ink-600">
                                        Stakes Shift — Start State
                                    </label>
                                    <input
                                        type="text"
                                        value={sceneBlueprintDraft.value_shift_start}
                                        onChange={(e) =>
                                            setSceneBlueprintDraft((prev) =>
                                                prev ? { ...prev, value_shift_start: e.target.value } : prev
                                            )
                                        }
                                        className="w-full bg-inset border border-edge-strong rounded-xl px-3 py-2 text-sm text-ink-900 focus:border-gold outline-none"
                                        placeholder="Opening emotional/stakes charge (e.g. Safe)"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-xs font-mono font-bold uppercase text-ink-600">
                                        Stakes Shift — End State
                                    </label>
                                    <input
                                        type="text"
                                        value={sceneBlueprintDraft.value_shift_end}
                                        onChange={(e) =>
                                            setSceneBlueprintDraft((prev) =>
                                                prev ? { ...prev, value_shift_end: e.target.value } : prev
                                            )
                                        }
                                        className="w-full bg-inset border border-edge-strong rounded-xl px-3 py-2 text-sm text-ink-900 focus:border-gold outline-none"
                                        placeholder="Closing charge (e.g. Compromised)"
                                    />
                                </div>
                                <div className="space-y-1.5 lg:col-span-2">
                                    <label className="text-xs font-mono font-bold uppercase text-ink-600">
                                        Exit Hook
                                    </label>
                                    <textarea
                                        value={sceneBlueprintDraft.exit_hook}
                                        onChange={(e) =>
                                            setSceneBlueprintDraft((prev) =>
                                                prev ? { ...prev, exit_hook: e.target.value } : prev
                                            )
                                        }
                                        rows={2}
                                        className="w-full bg-inset border border-edge-strong rounded-xl p-3 text-sm text-ink-900 focus:border-gold outline-none font-serif"
                                        placeholder="The lingering turn or unresolved cliffhanger launching the next scene..."
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-xs font-mono font-bold uppercase text-ink-600">
                                        Active Thread IDs (Comma-separated)
                                    </label>
                                    <input
                                        type="text"
                                        value={sceneBlueprintDraft.active_thread_ids_text}
                                        onChange={(e) =>
                                            setSceneBlueprintDraft((prev) =>
                                                prev ? { ...prev, active_thread_ids_text: e.target.value } : prev
                                            )
                                        }
                                        className="w-full bg-inset border border-edge-strong rounded-xl px-3 py-2 text-sm text-ink-900 focus:border-gold outline-none"
                                        placeholder="T1, T2..."
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-xs font-mono font-bold uppercase text-ink-600">
                                        Thread Collision
                                    </label>
                                    <input
                                        type="text"
                                        value={sceneBlueprintDraft.thread_weaving_notes}
                                        onChange={(e) =>
                                            setSceneBlueprintDraft((prev) =>
                                                prev ? { ...prev, thread_weaving_notes: e.target.value } : prev
                                            )
                                        }
                                        className="w-full bg-inset border border-edge-strong rounded-xl px-3 py-2 text-sm text-ink-900 focus:border-gold outline-none"
                                        placeholder="How competing threads cross-pressure one another..."
                                    />
                                </div>
                            </div>
                        )}

                        {blueprintActiveTab === 'sandbox' && (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <label className="text-xs font-mono font-bold uppercase text-ink-600">
                                        Physical Activity
                                    </label>
                                    <textarea
                                        value={sceneBlueprintDraft.surface_activity}
                                        onChange={(e) =>
                                            setSceneBlueprintDraft((prev) =>
                                                prev ? { ...prev, surface_activity: e.target.value } : prev
                                            )
                                        }
                                        rows={3}
                                        className="w-full bg-inset border border-edge-strong rounded-xl p-3 text-sm text-ink-900 focus:border-gold outline-none font-serif"
                                        placeholder="What the characters are physically doing with their hands/environment..."
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-xs font-mono font-bold uppercase text-gold-ink">
                                        Turning Point
                                    </label>
                                    <textarea
                                        value={sceneBlueprintDraft.the_hinge_moment}
                                        onChange={(e) =>
                                            setSceneBlueprintDraft((prev) =>
                                                prev ? { ...prev, the_hinge_moment: e.target.value } : prev
                                            )
                                        }
                                        rows={3}
                                        className="w-full bg-inset border border-edge-strong rounded-xl p-3 text-sm text-ink-900 focus:border-gold outline-none font-serif"
                                        placeholder="Specific gesture, slip, or discovery where the balance shifts..."
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-xs font-mono font-bold uppercase text-ink-600">
                                        POV Inner Tension
                                    </label>
                                    <textarea
                                        value={sceneBlueprintDraft.main_character_heart}
                                        onChange={(e) =>
                                            setSceneBlueprintDraft((prev) =>
                                                prev ? { ...prev, main_character_heart: e.target.value } : prev
                                            )
                                        }
                                        rows={3}
                                        className="w-full bg-inset border border-edge-strong rounded-xl p-3 text-sm text-ink-900 focus:border-gold outline-none font-serif"
                                        placeholder="Quiet yearning, defense mechanism, or unspoken fear..."
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-xs font-mono font-bold uppercase text-ink-600">
                                        Counterpart&apos;s Observable Pressure
                                    </label>
                                    <textarea
                                        value={sceneBlueprintDraft.other_character_heart}
                                        onChange={(e) =>
                                            setSceneBlueprintDraft((prev) =>
                                                prev ? { ...prev, other_character_heart: e.target.value } : prev
                                            )
                                        }
                                        rows={3}
                                        className="w-full bg-inset border border-edge-strong rounded-xl p-3 text-sm text-ink-900 focus:border-gold outline-none font-serif"
                                        placeholder="What the counterpart is quietly trying to offer, protect, or conceal..."
                                    />
                                </div>
                            </div>
                        )}

                        {blueprintActiveTab === 'atmosphere' && (
                            <div className="space-y-4">
                                <div className="space-y-1.5">
                                    <label className="text-xs font-mono font-bold uppercase text-ink-600">
                                        Staging &amp; Atmosphere
                                    </label>
                                    <textarea
                                        value={sceneBlueprintDraft.atmospheric_overview}
                                        onChange={(e) =>
                                            setSceneBlueprintDraft((prev) =>
                                                prev ? { ...prev, atmospheric_overview: e.target.value } : prev
                                            )
                                        }
                                        rows={4}
                                        className="w-full bg-inset border border-edge-strong rounded-xl p-3 text-sm text-ink-900 focus:border-gold outline-none font-serif leading-relaxed"
                                        placeholder="Spatial layout, usable props/obstacles, ambient life, and mood..."
                                    />
                                </div>
                                <div className="space-y-2">
                                    <label className="text-xs font-mono font-bold uppercase text-ink-600 block">
                                        Scene Dynamics (Click to toggle)
                                    </label>
                                    <div className="flex flex-wrap gap-1.5 bg-inset p-3 rounded-xl border border-edge-strong">
                                        {allModalityNames.map((modName, mIdx) => {
                                            const active = (sceneBlueprintDraft.modality_hand || []).some(
                                                (m) => m.toLowerCase() === modName.toLowerCase()
                                            );
                                            return (
                                                <button
                                                    key={mIdx}
                                                    type="button"
                                                    onClick={() => {
                                                        setSceneBlueprintDraft((prev) => {
                                                            if (!prev) return prev;
                                                            const cur = prev.modality_hand || [];
                                                            const next = active
                                                                ? cur.filter(
                                                                      (m) => m.toLowerCase() !== modName.toLowerCase()
                                                                  )
                                                                : [...cur, modName];
                                                            return { ...prev, modality_hand: next };
                                                        });
                                                    }}
                                                    className={`text-xs font-mono px-2.5 py-1 rounded-full border transition-all cursor-pointer ${
                                                        active
                                                            ? 'bg-gold-tint text-gold-ink border-gold-edge font-bold'
                                                            : 'bg-surface text-ink-600 border-edge hover:border-edge-strong'
                                                    }`}
                                                >
                                                    {active ? '✓ ' : '+ '}
                                                    {modName}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-mono font-bold uppercase text-ink-600">
                                            Opening State
                                        </label>
                                        <textarea
                                            value={sceneBlueprintDraft.entrance_conditions}
                                            onChange={(e) =>
                                                setSceneBlueprintDraft((prev) =>
                                                    prev ? { ...prev, entrance_conditions: e.target.value } : prev
                                                )
                                            }
                                            rows={2}
                                            className="w-full bg-inset border border-edge-strong rounded-xl p-3 text-sm text-ink-900 focus:border-gold outline-none"
                                            placeholder="Starting locations, held props, prior awareness..."
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-mono font-bold uppercase text-ink-600">
                                            Closing State
                                        </label>
                                        <textarea
                                            value={sceneBlueprintDraft.exit_conditions}
                                            onChange={(e) =>
                                                setSceneBlueprintDraft((prev) =>
                                                    prev ? { ...prev, exit_conditions: e.target.value } : prev
                                                )
                                            }
                                            rows={2}
                                            className="w-full bg-inset border border-edge-strong rounded-xl p-3 text-sm text-ink-900 focus:border-gold outline-none"
                                            placeholder="Closing positions, outcomes, carry-over state..."
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-mono font-bold uppercase text-ink-600">
                                            Immediate Friction
                                        </label>
                                        <textarea
                                            value={sceneBlueprintDraft.micro_conflict_and_tactic}
                                            onChange={(e) =>
                                                setSceneBlueprintDraft((prev) =>
                                                    prev
                                                        ? { ...prev, micro_conflict_and_tactic: e.target.value }
                                                        : prev
                                                )
                                            }
                                            rows={2}
                                            className="w-full bg-inset border border-edge-strong rounded-xl p-3 text-sm text-ink-900 focus:border-gold outline-none"
                                            placeholder="Immediate obstacle in the room and tactical maneuver..."
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-mono font-bold uppercase text-ink-600">
                                            Sensory Palette
                                        </label>
                                        <textarea
                                            value={sceneBlueprintDraft.sensory_palette}
                                            onChange={(e) =>
                                                setSceneBlueprintDraft((prev) =>
                                                    prev ? { ...prev, sensory_palette: e.target.value } : prev
                                                )
                                            }
                                            rows={2}
                                            className="w-full bg-inset border border-edge-strong rounded-xl p-3 text-sm text-ink-900 focus:border-gold outline-none"
                                            placeholder="Acoustic, tactile, visual/lighting sensory anchors..."
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-mono font-bold uppercase text-ink-600">
                                            Scene Pacing Tempo
                                        </label>
                                        <input
                                            type="text"
                                            value={sceneBlueprintDraft.scene_pacing_tempo}
                                            onChange={(e) =>
                                                setSceneBlueprintDraft((prev) =>
                                                    prev ? { ...prev, scene_pacing_tempo: e.target.value } : prev
                                                )
                                            }
                                            className="w-full bg-inset border border-edge-strong rounded-xl px-3 py-2 text-sm text-ink-900 focus:border-gold outline-none"
                                            placeholder="Rhythm, sentence velocity, pause structure..."
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-mono font-bold uppercase text-ink-600">
                                            Character Voice Directives
                                        </label>
                                        <textarea
                                            value={sceneBlueprintDraft.character_voice_directives}
                                            onChange={(e) =>
                                                setSceneBlueprintDraft((prev) =>
                                                    prev
                                                        ? { ...prev, character_voice_directives: e.target.value }
                                                        : prev
                                                )
                                            }
                                            rows={2}
                                            className="w-full bg-inset border border-edge-strong rounded-xl p-3 text-sm text-ink-900 focus:border-gold outline-none"
                                            placeholder="Speech cadence, verbal deflection, subtext markers..."
                                        />
                                    </div>
                                </div>
                            </div>
                        )}

        </>
    );
}
