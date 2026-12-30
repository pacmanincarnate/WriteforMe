/**
 * @module views/directive/ChangeEditor
 * A change taken by hand: what kind it is, what it is aimed at, and its fields. The fields the
 * change touches come first and the rest are folded, each showing what the story says now.
 */

import { useEffect, useRef, useState } from 'react';
import { MenuField, Trash2 } from '@/components';
import {
    actChoices,
    DIRECTIVE_ACTION_META,
    directiveChangeRows,
    directiveCurrentValues,
    directiveFieldsFor,
    directiveTargetMode,
    sceneChoices,
    sequenceChoices,
    type ChangeStory,
    type DirectiveField
} from '@/domain/story';
import { ChangeFieldInput } from './ChangeFieldInput';
import { MoreFields } from './MoreFields';
import type { DirectiveActionItem } from './directiveTypes';

/** How many fields are open when the change does not touch any yet. */
const OPEN_FIELDS = 4;

export interface ChangeEditorProps {
    act: DirectiveActionItem;
    story: ChangeStory;
    allNarrativeModes: Record<string, unknown>;
    onUpdateField: (key: string, value: unknown) => void;
    onUpdateDetail: (key: string, value: unknown) => void;
    /** Missing while part of the change is in the story: taking it off the plan would not take it back. */
    onRemove?: () => void;
    onDone: () => void;
}

function KindPicker({ act, onUpdateField }: Pick<ChangeEditorProps, 'act' | 'onUpdateField'>) {
    const groups = [...new Set(Object.values(DIRECTIVE_ACTION_META).map((meta) => meta.group))];
    return (
        <MenuField name="Kind of change" value={act.action_type} onChange={(type) => onUpdateField('action_type', type)}>
            {groups.map((group) => (
                <optgroup key={group} label={group}>
                    {Object.entries(DIRECTIVE_ACTION_META)
                        .filter(([, meta]) => meta.group === group)
                        .map(([type, meta]) => (
                            <option key={type} value={type}>
                                {meta.label}
                            </option>
                        ))}
                </optgroup>
            ))}
        </MenuField>
    );
}

function TargetPicker({ act, story, onUpdateField }: Pick<ChangeEditorProps, 'act' | 'story' | 'onUpdateField'>) {
    const mode = directiveTargetMode(act as Parameters<typeof directiveTargetMode>[0]);
    if (mode === 'none') return null;
    if (mode === 'scene') {
        return (
            <MenuField
                name="Scene"
                value={`${act.target_seq_idx ?? 0}-${act.target_scene_idx ?? 0}`}
                onChange={(value) => {
                    const [seqIdx, sceneIdx] = value.split('-').map(Number);
                    onUpdateField('target_seq_idx', seqIdx);
                    onUpdateField('target_scene_idx', sceneIdx);
                }}
            >
                {sceneChoices(story).map((group) => (
                    <optgroup key={group.label} label={group.label}>
                        {group.scenes.map((scene) => (
                            <option key={scene.value} value={scene.value}>
                                {scene.label}
                            </option>
                        ))}
                    </optgroup>
                ))}
            </MenuField>
        );
    }
    const isAct = mode === 'act';
    return (
        <MenuField
            name={isAct ? 'Act' : 'Sequence'}
            value={String((isAct ? act.target_act_idx : act.target_seq_idx) ?? 0)}
            onChange={(value) => onUpdateField(isAct ? 'target_act_idx' : 'target_seq_idx', Number(value))}
        >
            {(isAct ? actChoices(story) : sequenceChoices(story)).map((choice) => (
                <option key={choice.value} value={choice.value}>
                    {choice.label}
                </option>
            ))}
        </MenuField>
    );
}

export function ChangeEditor({ act, story, allNarrativeModes, onUpdateField, onUpdateDetail, onRemove, onDone }: ChangeEditorProps) {
    const input = act as Parameters<typeof directiveChangeRows>[0];
    const formRef = useRef<HTMLDivElement>(null);
    useEffect(() => formRef.current?.querySelector('select')?.focus(), []);
    const fields = directiveFieldsFor(act.action_type);
    const touched = (): string[] => directiveChangeRows(input, story).map((row) => row.field.key);
    // Which fields are open is settled when the kind is picked, so typing never moves a field.
    const [open, setOpen] = useState(() => ({ type: act.action_type, keys: touched() }));
    if (open.type !== act.action_type) setOpen({ type: act.action_type, keys: touched() });

    const current = directiveCurrentValues(input, story);
    const others = fields.filter((field) => !field.isTarget);
    const first = open.keys.length ? others.filter((field) => open.keys.includes(field.key)) : others.slice(0, OPEN_FIELDS);
    const rest = others.filter((field) => !first.includes(field));

    /** Another target means another name to go by, or the new one would be renamed to the old one. */
    const updateDetail = (key: string, value: unknown): void => {
        if (key === 'from_name' || key === 'to_name') {
            const pair = { from_name: current.from_name || '', to_name: current.to_name || '', [key]: value };
            onUpdateDetail('relationship_key', undefined);
            onUpdateDetail('from_name', pair.from_name);
            onUpdateDetail('to_name', pair.to_name);
            return;
        }
        if (key === 'thread_id') onUpdateDetail('name', undefined);
        if (key === 'secret_id') onUpdateDetail('title', undefined);
        onUpdateDetail(key, value);
    };
    const updateField = (key: string, value: unknown): void => {
        if (key === 'target_character_id') onUpdateDetail('name', undefined);
        onUpdateField(key, value);
    };

    const show = (field: DirectiveField) => (
        <label key={field.key} className="block space-y-1">
            <span className="block text-xs text-ink-600">{field.label}</span>
            <ChangeFieldInput
                field={field}
                act={act}
                story={story}
                current={current[field.key]}
                modes={allNarrativeModes}
                onUpdateField={updateField}
                onUpdateDetail={updateDetail}
            />
        </label>
    );

    return (
        <div ref={formRef} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <KindPicker act={act} onUpdateField={onUpdateField} />
                <TargetPicker act={act} story={story} onUpdateField={onUpdateField} />
            </div>
            {fields.filter((field) => field.isTarget).map(show)}
            {first.map(show)}
            {rest.length > 0 && (
                <MoreFields key={act.action_type}>
                    <div className="space-y-4">{rest.map(show)}</div>
                </MoreFields>
            )}
            <div className="flex items-center justify-between gap-3">
                {onRemove ? (
                    <button
                        type="button"
                        onClick={onRemove}
                        className="inline-flex items-center gap-1.5 min-h-11 md:min-h-9 px-3 -ml-3 rounded-lg text-xs font-bold text-ink-600 hover:text-blush-700 hover:bg-wash cursor-pointer"
                    >
                        <Trash2 size={13} /> Remove
                    </button>
                ) : (
                    <span />
                )}
                <button
                    type="button"
                    onClick={onDone}
                    className="min-h-11 md:min-h-9 px-4 rounded-lg border border-edge-strong bg-surface hover:bg-wash text-xs font-bold text-ink-800 cursor-pointer"
                >
                    Done
                </button>
            </div>
        </div>
    );
}
