/**
 * @module views/editorial/PolishInspector
 * Inspector mode only: the log of the last pass, and the read-only tools the investigator uses,
 * run by hand with their raw output.
 */

import { FoldedSection } from '@/components';
import type { EditorialHarnessLogEntry, EditorialViewProps, PolishScene } from './editorialTypes';
import { TOOL_METADATA_LIST } from './EditorialToolCatalog';

export type PolishInspectorProps = Pick<
    EditorialViewProps,
    | 'editorialToolName'
    | 'setEditorialToolName'
    | 'editorialToolArgs'
    | 'setEditorialToolArgs'
    | 'editorialToolOutput'
    | 'handleRunHarnessInspectorTool'
> & {
    scenes: PolishScene[];
    logs: EditorialHarnessLogEntry[];
};

export function PolishInspector({
    editorialToolName,
    setEditorialToolName,
    editorialToolArgs,
    setEditorialToolArgs,
    editorialToolOutput,
    handleRunHarnessInspectorTool,
    scenes,
    logs
}: PolishInspectorProps) {
    return (
                <FoldedSection title="Inspector" summary={`${logs.length} log lines, ${TOOL_METADATA_LIST.length} tools`}>
                    {logs.length > 0 && (
                        <ol className="font-mono text-xs text-ink-800 bg-inset p-4 rounded-xl border border-edge-strong max-h-64 overflow-y-auto space-y-1.5 break-words">
                            {logs.map((entry) => (
                                <li key={entry.id}>
                                    {entry.timestamp} [{entry.phase}] {entry.message}
                                </li>
                            ))}
                        </ol>
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div>
                            <label className="block text-xs font-bold text-ink-500 mb-1">
                                Tool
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
                            <label className="block text-xs font-bold text-ink-500 mb-1">
                                Scene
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
                                {scenes.map((sc) => (
                                    <option key={sc.sceneId} value={sc.sceneId}>
                                        {sc.sceneId} ({sc.title})
                                    </option>
                                ))}
                                {scenes.length === 0 && <option value="sc_0_0">sc_0_0</option>}
                            </select>
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-ink-500 mb-1">
                                Query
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
                                    placeholder="Text, pattern, character or topic"
                                    className="flex-1 bg-inset border border-edge-strong rounded-xl px-3 py-2 text-xs font-mono text-ink-900 outline-none focus:border-gold"
                                />
                                <button
                                    onClick={handleRunHarnessInspectorTool}
                                    className="px-4 py-2 rounded-xl bg-btn hover:bg-btn-hover text-btn-ink font-bold text-xs cursor-pointer shrink-0"
                                >
                                    Run tool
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
                            : 'No output yet'}
                    </div>
                </FoldedSection>
    );
}
