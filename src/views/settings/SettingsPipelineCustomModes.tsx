/**
 * @module views/settings/SettingsPipelineCustomModes
 * Custom narrative modes: list, edit, delete, and the icon picker.
 */

import { Check, ChevronDown, Edit3, Icon, Plus, Trash2, X } from '@/components';
import { AVAILABLE_ICONS } from '@/config';
import type { SettingsPipelineTabProps } from './settingsTypes';

type SettingsPipelineCustomModesProps = Pick<
    SettingsPipelineTabProps,
    | 'enableNarrativeLenses'
    | 'setEnableNarrativeLenses'
    | 'customModes'
    | 'editingModeId'
    | 'newModeId'
    | 'setNewModeId'
    | 'newModeContext'
    | 'setNewModeContext'
    | 'newModeIcon'
    | 'newModePrompt'
    | 'setNewModePrompt'
    | 'setIsIconPickerOpen'
    | 'handleStartEditCustomMode'
    | 'handleDeleteCustomMode'
    | 'handleSaveCustomMode'
    | 'handleCancelEditCustomMode'
    | 'showToast'
>;

export function SettingsPipelineCustomModes({
    enableNarrativeLenses,
    setEnableNarrativeLenses,
    customModes,
    editingModeId,
    newModeId,
    setNewModeId,
    newModeContext,
    setNewModeContext,
    newModeIcon,
    newModePrompt,
    setNewModePrompt,
    setIsIconPickerOpen,
    handleStartEditCustomMode,
    handleDeleteCustomMode,
    handleSaveCustomMode,
    handleCancelEditCustomMode,
    showToast,
}: SettingsPipelineCustomModesProps) {
    return (
            <div className="pt-6 border-t border-edge-strong space-y-4">
                <div className="flex justify-between items-center">
                    <div>
                        <label className="block text-xs font-bold text-ink-700 uppercase tracking-wider font-mono">
                            Narrative Pacing Lenses
                        </label>
                    </div>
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
                        className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors cursor-pointer p-0.5 ${
                            enableNarrativeLenses ? 'bg-btn' : 'bg-mist-300'
                        }`}
                        title={
                            enableNarrativeLenses
                                ? 'Click to temporarily disable narrative lenses'
                                : 'Click to enable narrative lenses'
                        }
                    >
                        <span
                            className={`inline-block h-5 w-5 transform rounded-full bg-surface transition-transform shadow-sm ${
                                enableNarrativeLenses ? 'translate-x-5' : 'translate-x-1'
                            }`}
                        />
                    </button>
                </div>
                <p className="text-xs text-ink-500">
                    {enableNarrativeLenses
                        ? 'When enabled, scenes have mode-specific narrative lenses (such as Action, Romance, Suspense, or Baseline Neutral) injected into beat choreography and prose drafting.'
                        : "Temporarily switched off. Beats and prose draft strictly from your story's core genre, tone, and writing style guide without mode-specific lens overrides."}
                </p>

                <div className="pt-2 border-t border-edge space-y-3">
                    <div className="flex justify-between items-center">
                        <label className="block text-[0.6875rem] font-bold text-ink-600 uppercase tracking-wider font-mono">
                            Custom Mode Library
                        </label>
                    </div>
                    <p className="text-xs text-ink-500">
                        Add and modify custom writing styles and lenses. They will be indexable by the structure agents
                        and selectable in the drop-downs.
                    </p>
                </div>

                {/* Custom Mode list */}
                {Object.keys(customModes).length > 0 && (
                    <div className="space-y-2">
                        <label className="text-xs font-bold text-ink-400 uppercase font-mono">
                            Existing Custom Modes
                        </label>
                        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                            {Object.values(customModes).map((mode) => {
                                const isCurrentlyEditing = editingModeId === mode.id;
                                return (
                                    <div
                                        key={mode.id}
                                        className={`p-3.5 rounded-xl border transition-all flex justify-between items-start gap-4 animate-fade-in shadow-2xs ${
                                            isCurrentlyEditing
                                                ? 'bg-inset border-gold-edge ring-1 ring-gold/40'
                                                : 'bg-inset border-edge-strong hover:border-gold-edge'
                                        }`}
                                    >
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-2 mb-1">
                                                <Icon
                                                    name={mode.icon || 'tag'}
                                                    className="w-3.5 h-3.5 text-gold-ink shrink-0"
                                                />
                                                <span className="text-xs font-bold text-gold-ink font-mono">
                                                    {mode.id}
                                                </span>
                                                {isCurrentlyEditing && (
                                                    <span className="text-xs uppercase font-mono px-2 py-0.5 rounded bg-gold-tint text-gold-ink font-bold">
                                                        Editing
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-xs text-ink-800 font-semibold mb-1 font-serif">
                                                {mode.context}
                                            </p>
                                            <p className="text-xs text-ink-500 line-clamp-2 italic font-mono">
                                                {mode.prompt}
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                            <button
                                                onClick={() => handleStartEditCustomMode(mode)}
                                                className={`transition-colors p-1 rounded hover:bg-wash ${
                                                    isCurrentlyEditing
                                                        ? 'text-gold-ink'
                                                        : 'text-ink-400 hover:text-gold-ink'
                                                }`}
                                                title="Edit Narrative Mode"
                                            >
                                                <Edit3 size={14} />
                                            </button>
                                            <button
                                                onClick={() => handleDeleteCustomMode(mode.id)}
                                                className="text-ink-400 hover:text-blush-600 transition-colors p-1 rounded hover:bg-blush-tint"
                                                title="Delete Narrative Mode"
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* Create / Edit mode form */}
                <div
                    className={`bg-inset p-4 sm:p-5 rounded-2xl border space-y-3.5 transition-all ${
                        editingModeId ? 'border-gold-edge shadow-xs' : 'border-edge-strong'
                    }`}
                >
                    {editingModeId ? (
                        <div className="flex justify-between items-center">
                            <div className="flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-gold animate-pulse"></span>
                                <h4 className="text-xs font-bold text-gold-ink font-mono uppercase">
                                    Edit Custom Mode: {editingModeId}
                                </h4>
                            </div>
                            <button
                                type="button"
                                onClick={handleCancelEditCustomMode}
                                className="text-xs font-semibold text-ink-500 hover:text-ink-800 transition-colors flex items-center gap-1"
                            >
                                <X size={12} /> Cancel
                            </button>
                        </div>
                    ) : (
                        <h4 className="text-xs font-bold text-ink-800 font-mono uppercase">Create Custom Mode</h4>
                    )}
                    <div>
                        <label className="block text-xs font-bold text-ink-500 uppercase font-mono mb-1">
                            Mode ID
                            {editingModeId && (
                                <span className="normal-case font-normal text-ink-400 ml-1.5">
                                    (renaming updates active scene assignments)
                                </span>
                            )}
                        </label>
                        <input
                            type="text"
                            value={newModeId}
                            onChange={(e) => setNewModeId(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ''))}
                            className="w-full bg-surface border border-edge-strong rounded-xl px-3 py-1.5 text-xs font-mono text-gold-ink focus:border-gold outline-none transition-colors"
                            placeholder="e.g. DARK_CYBERPUNK"
                        />
                    </div>
                    <div>
                        <label className="block text-xs font-bold text-ink-500 uppercase font-mono mb-1">
                            Context / Description (for AI Weaver selection)
                        </label>
                        <input
                            type="text"
                            value={newModeContext}
                            onChange={(e) => setNewModeContext(e.target.value)}
                            className="w-full bg-surface border border-edge-strong rounded-xl px-3 py-1.5 text-xs text-ink-800 focus:border-gold outline-none transition-colors"
                            placeholder="e.g. Gritty neon tech streets, focus on sensory body hacking."
                        />
                    </div>
                    <div>
                        <label className="block text-xs font-bold text-ink-500 uppercase font-mono mb-1">
                            Select Mode Icon
                        </label>
                        <button
                            type="button"
                            onClick={() => setIsIconPickerOpen(true)}
                            className="flex items-center gap-3 w-full bg-surface border border-edge-strong hover:border-edge-300 rounded-xl p-2 text-left transition-all group/btn shadow-2xs"
                        >
                            <div className="w-8 h-8 rounded-lg bg-inset border border-edge-strong flex items-center justify-center text-gold-ink shrink-0 group-hover/btn:border-gold/50 transition-colors">
                                <Icon name={newModeIcon} className="w-4 h-4" />
                            </div>
                            <div className="flex-1 min-w-0">
                                <div className="text-xs font-semibold text-ink-800 truncate">
                                    {AVAILABLE_ICONS.find((ico) => ico.value === newModeIcon)?.label || newModeIcon}
                                </div>
                                <div className="text-xs text-ink-400 mt-0.5">Click to choose from the icon library</div>
                            </div>
                            <ChevronDown
                                size={14}
                                className="text-ink-400 group-hover/btn:text-ink-600 transition-colors"
                            />
                        </button>
                    </div>
                    <div>
                        <label className="block text-xs font-bold text-ink-500 uppercase font-mono mb-1">
                            Prompt Injection Instructions (for Writing Agent)
                        </label>
                        <textarea
                            value={newModePrompt}
                            onChange={(e) => setNewModePrompt(e.target.value)}
                            className="w-full h-20 bg-surface border border-edge-strong rounded-xl px-3 py-2 text-xs text-ink-800 focus:border-gold outline-none transition-colors resize-none leading-relaxed"
                            placeholder="e.g. CURRENT LENS: DARK CYBERPUNK. Point the camera at mechanical hums, oily rain, and synthetic implants. Sentences should feel metallic..."
                        />
                    </div>
                    {editingModeId ? (
                        <div className="flex items-center gap-2">
                            <button
                                onClick={handleSaveCustomMode}
                                className="flex-1 bg-btn hover:bg-btn-hover text-btn-ink font-bold py-2 rounded-xl text-xs transition-all shadow-sm flex justify-center items-center gap-1.5 active:scale-95 cursor-pointer"
                            >
                                <Check size={14} /> Update Narrative Mode
                            </button>
                            <button
                                type="button"
                                onClick={handleCancelEditCustomMode}
                                className="px-4 bg-surface hover:bg-wash border border-edge-strong text-ink-700 font-semibold py-2 rounded-xl text-xs transition-all shadow-2xs flex justify-center items-center gap-1 cursor-pointer"
                            >
                                <X size={14} /> Cancel
                            </button>
                        </div>
                    ) : (
                        <button
                            onClick={handleSaveCustomMode}
                            className="w-full bg-btn hover:bg-btn-hover text-btn-ink font-bold py-2 rounded-xl text-xs transition-all shadow-sm flex justify-center items-center gap-1 active:scale-95 cursor-pointer"
                        >
                            <Plus size={14} /> Add Narrative Mode
                        </button>
                    )}
                </div>
            </div>
    );
}
