/**
 * @module views/settings/SettingsLenses
 * Lenses: whether scenes are written through one, and the author's own beside the built-in ones.
 * The form is open while a lens is added or edited.
 */

import { useState } from 'react';
import { ChevronDown, Edit3, Icon, Plus, SettingGroup, SettingRow, Switch } from '@/components';
import { AVAILABLE_ICONS, lensLabel } from '@/config';
import type { SettingsCustomMode, SettingsPipelineTabProps } from './settingsTypes';

const LENSES = 'Write each scene through a lens';
const FIELD =
    'w-full bg-surface border border-edge-strong rounded-xl px-3 py-2 min-h-11 md:min-h-0 text-sm text-ink-900 focus:border-gold outline-none transition-colors';
const BUTTON =
    'min-h-11 md:min-h-[2.375rem] px-4 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer';
const PLAIN = `${BUTTON} bg-surface hover:bg-lift border border-edge-strong text-ink-800`;

type SettingsLensesProps = Pick<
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
    | 'requestConfirm'
>;

function LensForm(props: SettingsLensesProps & { onClose: () => void }) {
    const { editingModeId, newModeIcon, onClose } = props;
    const iconName = AVAILABLE_ICONS.find((icon) => icon.value === newModeIcon)?.label || newModeIcon;
    const cancel = () => {
        props.handleCancelEditCustomMode();
        onClose();
    };
    const save = () => {
        if (props.handleSaveCustomMode()) onClose();
    };
    return (
        <div className="py-5 space-y-4">
            <label className="block space-y-1 text-xs font-bold text-ink-700">
                Name
                <input
                    type="text"
                    autoFocus
                    value={props.newModeId}
                    onChange={(e) => props.setNewModeId(e.target.value)}
                    className={`${FIELD} font-normal`}
                    placeholder="Dark cyberpunk"
                />
            </label>
            <label className="block space-y-1 text-xs font-bold text-ink-700">
                When to use it
                <input
                    type="text"
                    value={props.newModeContext}
                    onChange={(e) => props.setNewModeContext(e.target.value)}
                    className={`${FIELD} font-normal`}
                    placeholder="Scenes in the lower city, at night"
                />
            </label>
            <label className="block space-y-1 text-xs font-bold text-ink-700">
                How scenes are written in it
                <textarea
                    value={props.newModePrompt}
                    onChange={(e) => props.setNewModePrompt(e.target.value)}
                    rows={4}
                    className={`${FIELD} font-normal leading-relaxed`}
                    placeholder="Stay close to machines, oily rain and implants. Short sentences with hard sounds."
                />
            </label>
            <div className="space-y-1">
                <span aria-hidden="true" className="block text-xs font-bold text-ink-700">
                    Icon
                </span>
                <button
                    type="button"
                    onClick={() => props.setIsIconPickerOpen(true)}
                    aria-label={`Icon: ${iconName}`}
                    className={`${PLAIN} font-semibold`}
                >
                    <Icon name={newModeIcon} className="w-4 h-4 text-gold-ink" />
                    {iconName}
                    <ChevronDown size={14} aria-hidden="true" className="text-ink-500" />
                </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                {editingModeId && (
                    <button
                        type="button"
                        onClick={() => props.handleDeleteCustomMode(editingModeId)}
                        className={`${BUTTON} text-blush-700 hover:bg-blush-tint -ml-2`}
                    >
                        Delete
                    </button>
                )}
                <button type="button" onClick={cancel} className={`${PLAIN} ml-auto`}>
                    Cancel
                </button>
                <button
                    type="button"
                    onClick={save}
                    className={`${BUTTON} bg-btn hover:bg-btn-hover text-btn-ink shadow-sm`}
                >
                    {editingModeId ? 'Save' : 'Add lens'}
                </button>
            </div>
        </div>
    );
}

export function SettingsLenses(props: SettingsLensesProps) {
    const { enableNarrativeLenses, setEnableNarrativeLenses, customModes, editingModeId } = props;
    const isTyped = Boolean(props.newModeId || props.newModeContext || props.newModePrompt);
    // A new lens that was half typed when the tab was left is still there.
    const [isAdding, setIsAdding] = useState(isTyped && !editingModeId);
    const edited = editingModeId ? customModes[editingModeId] : undefined;
    const hasChanges = edited
        ? props.newModeId !== lensLabel(edited.id) ||
          props.newModeContext !== (edited.context || '') ||
          props.newModePrompt !== (edited.prompt || '')
        : isTyped;
    const edit = (mode: SettingsCustomMode) => {
        const open = () => {
            setIsAdding(false);
            props.handleStartEditCustomMode(mode);
        };
        if (!hasChanges) return open();
        props.requestConfirm({
            title: 'Discard what you typed?',
            message: `The open lens is not saved. “${lensLabel(mode.id)}” takes its place.`,
            confirmLabel: 'Discard',
            danger: true,
            onConfirm: open
        });
    };
    const form = <LensForm {...props} onClose={() => setIsAdding(false)} />;
    return (
        <SettingGroup title="Lenses">
            <SettingRow
                title={LENSES}
                help={
                    enableNarrativeLenses
                        ? 'The plan of a scene picks one, such as romance or suspense, and it can be changed there.'
                        : 'Scenes are written in the style of the story alone.'
                }
            >
                <Switch checked={enableNarrativeLenses} onChange={setEnableNarrativeLenses} name={LENSES} />
            </SettingRow>
            {Object.values(customModes).map((mode) =>
                mode.id === editingModeId ? (
                    <div key={mode.id}>{form}</div>
                ) : (
                    <button
                        key={mode.id}
                        type="button"
                        onClick={() => edit(mode)}
                        title={`Edit ${lensLabel(mode.id)}`}
                        className="group w-full py-4 text-left flex items-start gap-3 cursor-pointer"
                    >
                        <Icon name={mode.icon || 'tag'} className="mt-0.5 w-4 h-4 text-gold-ink shrink-0" />
                        <span className="flex-1 min-w-0">
                            <span className="block text-sm font-semibold text-ink-900">
                                {lensLabel(mode.id)}
                            </span>
                            <span className="block text-[0.8125rem] text-ink-500">{mode.context}</span>
                        </span>
                        <Edit3
                            size={14}
                            aria-hidden="true"
                            className="mt-1 shrink-0 text-ink-400 group-hover:text-gold-ink"
                        />
                    </button>
                )
            )}
            {isAdding && !editingModeId && form}
            {!isAdding && !editingModeId && (
                <div className="py-3">
                    <button type="button" onClick={() => setIsAdding(true)} className={PLAIN}>
                        <Plus size={14} aria-hidden="true" /> New lens
                    </button>
                </div>
            )}
        </SettingGroup>
    );
}
