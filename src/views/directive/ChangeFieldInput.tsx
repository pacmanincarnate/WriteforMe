/**
 * @module views/directive/ChangeFieldInput
 * One field of a change, edited the way its kind asks for: a line, a longer text, a pick from
 * the story, or pairs of words to find and replace.
 */

import type React from 'react';
import { MenuField, Plus, X } from '@/components';
import { groupNarrativeModesForSelect, resolveNarrativeModeId } from '@/config';
import {
    directiveValueText,
    scenePlaceChoices,
    sequencePlaceChoices,
    storyChoices,
    type ChangeStory,
    type DirectiveChoice,
    type DirectiveField
} from '@/domain/story';
import type { DirectiveActionItem, DirectiveLineEditItem } from './directiveTypes';

const input =
    'w-full min-w-0 bg-surface border border-edge-strong rounded-xl px-3 py-2 text-sm max-md:text-base text-ink-900 outline-none focus:border-gold';

function TextInput({ label, value, onChange, minRows = 2 }: { label: string; value: string; onChange: (next: string) => void; minRows?: number }) {
    return (
        // A hidden copy of the text gives the field its height, so nothing scrolls inside it.
        <span className="grid">
            <span aria-hidden="true" className={`${input} invisible whitespace-pre-wrap break-words [grid-area:1/1] leading-relaxed`}>
                {`${value}\n`}
            </span>
            <textarea
                aria-label={label}
                value={value}
                rows={minRows}
                onChange={(e) => onChange(e.target.value)}
                className={`${input} [grid-area:1/1] resize-none overflow-hidden leading-relaxed`}
            />
        </span>
    );
}

function Pick({ label, value, choices, onChange, empty }: { label: string; value: string; choices: readonly DirectiveChoice[]; onChange: (next: string) => void; empty?: string }) {
    const isListed = choices.some((choice) => choice.value === value);
    return (
        <MenuField name={label} value={value} onChange={onChange}>
            {(empty !== undefined || !value) && <option value="">{empty ?? 'Pick one'}</option>}
            {value && !isListed && <option value={value}>{value}</option>}
            {choices.map((choice) => (
                <option key={choice.value} value={choice.value}>
                    {choice.label}
                </option>
            ))}
        </MenuField>
    );
}

function LensPick({ label, value, modes, onChange }: { label: string; value: string; modes: Record<string, unknown>; onChange: (next: string) => void }) {
    const { grouped, uncategorized } = groupNarrativeModesForSelect(modes);
    const name = (key: string): string => directiveValueText({ key: '', label: '', kind: 'lens' }, key);
    const option = (key: string): React.ReactNode => (
        <option key={key} value={key}>
            {name(key)}
        </option>
    );
    const current = value ? resolveNarrativeModeId(value, modes) : '';
    return (
        <MenuField name={label} value={current} onChange={onChange}>
            <option value="">As it is</option>
            {current && !(current in modes) && option(current)}
            {grouped.map((group) => (
                <optgroup key={group.category} label={group.category}>
                    {group.keys.map(option)}
                </optgroup>
            ))}
            {uncategorized.map(option)}
        </MenuField>
    );
}

function EditPairs({ act, onUpdateDetail }: { act: DirectiveActionItem; onUpdateDetail: (key: string, value: unknown) => void }) {
    const first = { find: String(act.details.find_text || ''), replace: String(act.details.replace_text || '') };
    const pairs: DirectiveLineEditItem[] = [first, ...(act.details.line_edits || [])];
    // A single edit can carry more pairs only when the change replaces words directly.
    const canAdd = act.action_type === 'LINE_EDIT_PROSE';
    const save = (at: number, patch: Partial<DirectiveLineEditItem>): void => {
        if (at === 0) {
            if (patch.find !== undefined) onUpdateDetail('find_text', patch.find);
            if (patch.replace !== undefined) onUpdateDetail('replace_text', patch.replace);
            return;
        }
        onUpdateDetail('line_edits', pairs.slice(1).map((pair, idx) => (idx === at - 1 ? { ...pair, ...patch } : pair)));
    };
    const shown = pairs.map((pair, at) => ({ pair, at })).filter(({ pair, at }) => at > 0 || pairs.length === 1 || pair.find);
    return (
        <span className="block space-y-3">
            {shown.map(({ pair, at }) => (
                <span key={at} className="flex items-start gap-2">
                    <span className="flex-1 min-w-0 space-y-1.5">
                        <TextInput label="Find" minRows={1} value={String(pair.find || '')} onChange={(find) => save(at, { find })} />
                        <TextInput label="Replace with" minRows={1} value={String(pair.replace || '')} onChange={(replace) => save(at, { replace })} />
                    </span>
                    {at > 0 && (
                        <button
                            type="button"
                            aria-label="Remove these words"
                            onClick={() => onUpdateDetail('line_edits', pairs.slice(1).filter((_pair, idx) => idx !== at - 1))}
                            className="shrink-0 w-11 h-11 md:w-8 md:h-8 flex items-center justify-center rounded-lg text-ink-500 hover:text-ink-900 hover:bg-wash cursor-pointer"
                        >
                            <X size={14} />
                        </button>
                    )}
                </span>
            ))}
            {canAdd && (
                <button
                    type="button"
                    onClick={() => onUpdateDetail('line_edits', [...pairs.slice(1), { find: '', replace: '' }])}
                    className="inline-flex items-center gap-1.5 min-h-11 md:min-h-0 text-xs font-bold text-ink-700 hover:text-ink-900 cursor-pointer"
                >
                    <Plus size={13} /> More words
                </button>
            )}
        </span>
    );
}

export interface ChangeFieldInputProps {
    field: DirectiveField;
    act: DirectiveActionItem;
    story: ChangeStory;
    /** What the story holds now: shown until the change says something else. */
    current: unknown;
    modes: Record<string, unknown>;
    onUpdateField: (key: string, value: unknown) => void;
    onUpdateDetail: (key: string, value: unknown) => void;
}

export function ChangeFieldInput({ field, act, story, current, modes, onUpdateField, onUpdateDetail }: ChangeFieldInputProps) {
    const given = field.isOnAction ? act[field.key] : act.details[field.key];
    // The pair of a relationship can also come as one key, which the story side has taken apart.
    const raw = field.key === 'from_name' || field.key === 'to_name' ? current : (given ?? current);
    const save = (value: string): void => {
        if (field.isOnAction) onUpdateField(field.key, value);
        else onUpdateDetail(field.key, value);
    };
    const seqIdx = Number(act.target_seq_idx ?? 0);
    switch (field.kind) {
        case 'edits':
            return <EditPairs act={act} onUpdateDetail={onUpdateDetail} />;
        case 'choice':
            return (
                <Pick
                    label={field.label}
                    value={field.options?.find(([id]) => id.toLowerCase() === String(raw ?? '').toLowerCase())?.[0] || ''}
                    choices={(field.options || []).map(([value, label]) => ({ value, label }))}
                    onChange={save}
                />
            );
        case 'lens':
            return <LensPick label={field.label} value={String(raw || '')} modes={modes} onChange={save} />;
        case 'place': {
            if (act.action_type === 'MOVE_SCENE') {
                const from = Number(act.target_scene_idx ?? 0);
                return <Pick label={field.label} value={String(given ?? from)} choices={scenePlaceChoices(story, seqIdx, from)} onChange={save} />;
            }
            const choices =
                act.action_type === 'ADD_SCENE'
                    ? scenePlaceChoices(story, seqIdx, null)
                    : sequencePlaceChoices(story, Number(act.target_act_idx ?? 0));
            const last = choices[choices.length - 1].value;
            return <Pick label={field.label} value={String(given ?? '') || last} choices={choices} onChange={save} />;
        }
        case 'name':
        case 'castMember':
        case 'thread':
        case 'secret':
        case 'topic':
        case 'claim': {
            const choices = storyChoices(field.kind, story);
            const readers = field.key === 'holder_id' ? [{ value: 'meta_reader', label: 'The reader' }] : [];
            return (
                <Pick
                    label={field.label}
                    value={String(raw ?? '')}
                    choices={[...readers, ...choices]}
                    onChange={save}
                    empty={field.isTarget ? undefined : 'Nobody'}
                />
            );
        }
        case 'line':
        case 'names':
            return (
                <input
                    type="text"
                    aria-label={field.label}
                    value={typeof given === 'string' ? given : directiveValueText(field, raw)}
                    onChange={(e) => save(e.target.value)}
                    className={input}
                />
            );
        default:
            return (
                <TextInput
                    label={field.label}
                    value={typeof given === 'string' ? given : directiveValueText(field, raw)}
                    onChange={save}
                />
            );
    }
}
