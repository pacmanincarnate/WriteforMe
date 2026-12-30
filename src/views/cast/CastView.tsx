/**
 * @module views/cast/CastView
 * Everyone in the story as short cards, each opening in a reader that has all there is about them.
 * Under them the cast board, which checks that the cast covers the story.
 */

import React, { useMemo, useRef } from 'react';
import {
    EditorialSubNav,
    Plus,
    Upload,
    Users,
    type CharacterCardCharacter,
    type EditorialSubNavProps,
    type StudioFormField
} from '@/components';
import { CORNER_ROLE_OPTIONS, VIEW_LABELS } from '@/config';
import { CHARACTER_LABELS } from '@/config/storyFieldLabels';
import type { AudioStoryLike } from '@/domain/audio';
import { castChecks, newCastMember } from '@/domain/cast';
import { CAST_FILE_ACCEPT, useCastFieldEditor, useCastImport, useRemoveCharacter } from '@/hooks';
import { CastBoardPanel } from './CastBoardPanel';
import { CastCards } from './CastCards';
import type { CastAudio } from './CharacterVoice';

export type CastCharacterRecord = CharacterCardCharacter & { name: string };

export interface CastStory extends AudioStoryLike {
    cast?: CastCharacterRecord[];
    character_states?: Record<string, Record<string, unknown>>;
    user_edited?: Record<string, boolean>;
    [key: string]: unknown;
}

export interface CastOpenFormOptions {
    title: string;
    subtitle?: string;
    submitLabel?: string;
    cancelLabel?: string;
    fields: StudioFormField[];
    onSubmit?: (data: Record<string, string>) => void;
}

export interface CastViewProps {
    view: string;
    setView: (viewId: string) => void;
    story: CastStory;
    storyRef: React.MutableRefObject<CastStory>;
    setStory: (updaterOrValue: CastStory | ((prev: CastStory) => CastStory)) => CastStory | void;
    isInspectorMode: boolean;
    selectedSequence: number | null;
    selectedScene: number | null;
    loadedImages: {
        portraits?: Record<string, string | null>;
        [key: string]: unknown;
    };
    portraitLoading: Record<string, boolean>;
    openEditModal: (title: string, currentVal: string, onSave: (val: string) => void) => void;
    openFormModal: (opts: CastOpenFormOptions) => unknown;
    showToast: (msg: string, type?: string, options?: { actionLabel: string; onAction: () => void }) => void;
    generateCharacterPortrait: (char: CharacterCardCharacter) => void;
    uploadCharacterPortrait: (char: CharacterCardCharacter, file: File) => void;
    removeCharacterPortrait: (char: CharacterCardCharacter) => void;
    audio: CastAudio;
}

const BUTTON =
    'min-h-11 md:min-h-[2.375rem] text-xs font-bold px-4 rounded-xl flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer';

const NEW_CHARACTER_FIELDS: StudioFormField[] = [
    { key: 'name', label: CHARACTER_LABELS.name, type: 'text', required: true },
    {
        key: 'role',
        label: CHARACTER_LABELS.role,
        placeholder: 'Protagonist, mentor, chief engineer',
        type: 'text'
    },
    { key: 'summary', label: 'Who they are', type: 'textarea' },
    { key: 'core_desire', label: 'What they want', type: 'text' },
    { key: 'core_flaw', label: CHARACTER_LABELS.core_flaw, type: 'text' },
    {
        key: 'corner_role',
        label: CHARACTER_LABELS.corner_role,
        type: 'select',
        defaultValue: 'SUPPORTING',
        options: CORNER_ROLE_OPTIONS.map(({ value, label, hint }) => ({ value, label: `${label}: ${hint}` }))
    }
];

export function CastView(props: CastViewProps) {
    const { view, setView, story, storyRef, setStory, openFormModal, showToast, audio } = props;
    const saveField = useCastFieldEditor({
        storyRef: storyRef as never,
        setStory: setStory as never,
        commitVoiceEditUpdate: audio.commitVoiceEditUpdate,
        showToast
    });
    const removeCharacter = useRemoveCharacter({ storyRef, setStory, showToast });
    const { importCastFiles } = useCastImport({
        story,
        storyRef,
        setStory,
        showToast,
        uploadCharacterPortrait: props.uploadCharacterPortrait
    });
    const warnings = useMemo(() => castChecks(story).filter((c) => c.severity === 'warn').length, [story]);
    const board = useRef<HTMLDetailsElement | null>(null);
    const showChecks = () => {
        if (!board.current) return;
        board.current.open = true;
        board.current.scrollIntoView({ block: 'start' });
        board.current.querySelector('summary')?.focus({ preventScroll: true });
    };
    const addCharacter = () =>
        openFormModal({
            title: 'New character',
            submitLabel: 'Add character',
            fields: NEW_CHARACTER_FIELDS,
            onSubmit: (typed) => {
                const member = newCastMember(typed, `char_${Date.now()}`);
                if (!member) return;
                setStory((prev) => ({ ...prev, cast: [...(prev.cast || []), member] }));
                showToast(`“${member.name}” added`, 'success');
            }
        });

    return (
        <div className="max-w-7xl mx-auto space-y-6 animate-fade-in pb-24">
            <EditorialSubNav
                activeView={view}
                onSelectView={setView}
                story={story as EditorialSubNavProps['story']}
                isInspectorMode={props.isInspectorMode}
                selectedSequence={props.selectedSequence}
                selectedScene={props.selectedScene}
            />
            <div className="bg-surface p-6 sm:p-7 rounded-2xl border border-edge shadow-sm flex flex-col sm:flex-row sm:flex-wrap justify-between items-start sm:items-center gap-4">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <h2 className="text-2xl font-bold font-serif text-ink-900 flex items-center gap-2.5 tracking-tight">
                        <Users className="text-gold-ink" size={22} /> {VIEW_LABELS.cast}
                    </h2>
                    {warnings > 0 && (
                        <button
                            type="button"
                            data-testid="cast-check-count"
                            onClick={showChecks}
                            className="min-h-11 md:min-h-0 text-sm font-semibold text-gold-ink hover:underline cursor-pointer"
                        >
                            {warnings} {warnings === 1 ? 'warning' : 'warnings'}
                        </button>
                    )}
                </div>
                <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                    <input
                        type="file"
                        id="characterCardFileInput"
                        accept={CAST_FILE_ACCEPT}
                        multiple
                        className="hidden"
                        onChange={(e) => {
                            const files = Array.from(e.target.files || []);
                            e.target.value = '';
                            if (files.length > 0) void importCastFiles(files);
                        }}
                    />
                    <button
                        type="button"
                        onClick={() => document.getElementById('characterCardFileInput')?.click()}
                        className={`${BUTTON} bg-surface hover:bg-lift border border-edge-strong text-ink-700`}
                        title="Character sheets written as Markdown, and character cards (JSON, PNG or CHARX) from SillyTavern, Chub, Agnai, RisuAI and similar apps. Pick one file or many."
                    >
                        <Upload size={14} aria-hidden="true" /> Import characters
                    </button>
                    <button
                        type="button"
                        onClick={addCharacter}
                        className={`${BUTTON} bg-btn hover:bg-btn-hover text-btn-ink`}
                    >
                        <Plus size={14} aria-hidden="true" /> Add character
                    </button>
                </div>
            </div>

            <CastCards
                story={story}
                setStory={setStory}
                setView={setView}
                audio={audio}
                loadedImages={props.loadedImages}
                portraitLoading={props.portraitLoading}
                openEditModal={props.openEditModal}
                saveField={saveField}
                removeCharacter={removeCharacter}
                generateCharacterPortrait={props.generateCharacterPortrait}
                uploadCharacterPortrait={props.uploadCharacterPortrait}
                removeCharacterPortrait={props.removeCharacterPortrait}
            />
            <CastBoardPanel panelRef={board} story={story} setStory={(updater) => setStory(updater)} />
        </div>
    );
}
