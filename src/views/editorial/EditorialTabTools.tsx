/**
 * @module views/editorial/EditorialTabTools
 * Phase 5 tab: the 11-tool read-only XML manuscript inspector with structured telemetry output.
 */

import { Microscope } from '@/components';
import type { EditorialSceneEntry, EditorialViewProps } from './editorialTypes';
import { TOOL_METADATA_LIST } from './EditorialToolCatalog';

type EditorialTabToolsProps = Pick<
    EditorialViewProps,
    | 'editorialToolName'
    | 'setEditorialToolName'
    | 'editorialToolArgs'
    | 'setEditorialToolArgs'
    | 'editorialToolOutput'
    | 'handleRunHarnessInspectorTool'
> & {
    draftedList: EditorialSceneEntry[];
};

export function EditorialTabTools({
    editorialToolName,
    setEditorialToolName,
    editorialToolArgs,
    setEditorialToolArgs,
    editorialToolOutput,
    handleRunHarnessInspectorTool,
    draftedList,
}: EditorialTabToolsProps) {
    return (
                <div className="bg-surface p-6 rounded-2xl border border-edge shadow-sm space-y-4">
                    <div className="border-b border-edge-soft pb-3">
                        <h3 className="text-base font-bold font-serif text-ink-900 flex items-center gap-2">
                            <Microscope size={18} className="text-gold-ink" /> 11-Tool Read-Only
                            XML Manuscript Inspection Suite
                        </h3>
                        <p className="text-xs text-ink-500">
                            Directly invoke any of the 11 deterministic manuscript inspection tools
                            used by the Autonomous Editorial Investigator Agent.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div>
                            <label className="block text-xs font-mono font-bold uppercase text-ink-500 mb-1">
                                Select Inspection Tool
                            </label>
                            <select
                                value={editorialToolName}
                                onChange={(e) => setEditorialToolName(e.target.value)}
                                className="w-full bg-inset border border-edge-strong rounded-xl px-3 py-2 text-xs font-mono text-ink-900 outline-none focus:border-gold"
                            >
                                {TOOL_METADATA_LIST.map((tm) => (
                                    <option key={tm.id} value={tm.id}>
                                        {tm.label}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="block text-xs font-mono font-bold uppercase text-ink-500 mb-1">
                                Scene Coordinate (scene_id)
                            </label>
                            <select
                                value={editorialToolArgs.scene_id}
                                onChange={(e) =>
                                    setEditorialToolArgs((prev) => ({
                                        ...prev,
                                        scene_id: e.target.value
                                    }))
                                }
                                className="w-full bg-inset border border-edge-strong rounded-xl px-3 py-2 text-xs font-mono text-ink-900 outline-none focus:border-gold"
                            >
                                {draftedList.map((sc) => (
                                    <option key={sc.sceneId} value={sc.sceneId}>
                                        {sc.sceneId} ({sc.title})
                                    </option>
                                ))}
                                {draftedList.length === 0 && <option value="sc_0_0">sc_0_0</option>}
                            </select>
                        </div>

                        <div>
                            <label className="block text-xs font-mono font-bold uppercase text-ink-500 mb-1">
                                Query / Pattern / Character / Topic
                            </label>
                            <div className="flex gap-2">
                                <input
                                    type="text"
                                    value={
                                        editorialToolArgs.query || editorialToolArgs.pattern || ''
                                    }
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        setEditorialToolArgs((prev) => ({
                                            ...prev,
                                            query: val,
                                            pattern: val,
                                            character_id: val,
                                            topic_or_entity_id: val,
                                            thread_id: val
                                        }));
                                    }}
                                    placeholder="Optional search query, regex, or character..."
                                    className="flex-1 bg-inset border border-edge-strong rounded-xl px-3 py-2 text-xs font-mono text-ink-900 outline-none focus:border-gold"
                                />
                                <button
                                    onClick={handleRunHarnessInspectorTool}
                                    className="px-4 py-2 rounded-xl bg-btn hover:bg-btn-hover text-btn-ink font-bold text-xs cursor-pointer shrink-0"
                                >
                                    Run Tool
                                </button>
                            </div>
                        </div>
                    </div>

                    <div className="text-xs text-ink-500 font-mono">
                        {TOOL_METADATA_LIST.find((t) => t.id === editorialToolName)?.desc}
                    </div>

                    <div className="bg-inset p-4 rounded-xl border border-edge-strong font-mono text-xs text-ink-800 max-h-96 overflow-y-auto whitespace-pre-wrap">
                        {editorialToolOutput
                            ? JSON.stringify(editorialToolOutput, null, 2)
                            : 'Click "Run Tool" to inspect structured XML manuscript telemetry, GESM epistemic state, or blast radius.'}
                    </div>
                </div>
    );
}
