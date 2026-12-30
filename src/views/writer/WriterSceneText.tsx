/**
 * @module views/writer/WriterSceneText
 * The text of the scene, to read and to change: what the slop audit found in it, what the last
 * change did to it, the editor, and the picture above it.
 */

import { useRef } from 'react';
import { AlertTriangle, Check, CRITIQUE_TITLE, Edit3, Highlighter } from '@/components';
import { proseEntryText } from '@/domain/story';
import { useKeepsPlace } from '@/hooks';
import { useProseEditor } from '@/hooks/useProseEditor';
import { useSceneChanges } from '@/hooks/useSceneChanges';
import { useSceneWritingStore } from '@/stores';
import { formatReaderProse } from '@/utils';
import { PassageSelectionPopover } from './PassageSelectionPopover';
import { ProseEditorBox } from './ProseEditorBox';
import { SceneIllustration } from './SceneIllustration';
import { SceneWithoutText } from './SceneWithoutText';
import { SceneWritingStatus, useIsSceneBeingWritten } from './SceneWritingStatus';
import { SecretLeakBanner } from './SecretLeakBanner';
import { SlopAuditButton, SlopAuditDrawer } from './SlopAuditDrawer';
import type { WriterProseRecord, WriterViewProps } from './writerTypes';

type WriterSceneTextProps = Pick<
    WriterViewProps,
    | 'story'
    | 'setStory'
    | 'storyRef'
    | 'loading'
    | 'loadingImages'
    | 'loadedImages'
    | 'writerSlopAudit'
    | 'slopAuditDrawerOpen'
    | 'setSlopAuditDrawerOpen'
    | 'isRunningManualSlopClean'
    | 'generateSceneImage'
    | 'deleteSceneImage'
    | 'handleRewritePassage'
    | 'handleAutoGenerateScene'
    | 'handleRunManualSlopClean'
    | 'handleAddStoryAllowlistItem'
    | 'handleRemoveStoryAllowlistItem'
    | 'openCritiqueModal'
    | 'showToast'
> & {
    isVisible: boolean;
    sceneTitle: string;
    writerBeatKey: string;
    selectedSequence: number;
    selectedScene: number;
};

const TOOL =
    'px-2.5 py-1 min-h-11 md:min-h-0 rounded-lg text-xs font-bold border flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap';
const TOOL_OFF = `${TOOL} bg-surface hover:bg-lift border-edge-strong text-ink-800`;
const TOOL_ON = `${TOOL} bg-btn hover:bg-btn-hover border-transparent text-btn-ink`;

export function WriterSceneText(props: WriterSceneTextProps) {
    const { story, setStory, storyRef, writerBeatKey, selectedSequence, selectedScene, showToast } = props;
    const stored = story.prose?.[writerBeatKey];
    const prose: WriterProseRecord | null =
        stored && typeof stored === 'object' ? (stored as WriterProseRecord) : null;
    const text = proseEntryText(stored);
    const picture = `scene_${writerBeatKey}`;

    const editor = useProseEditor({
        story,
        seqIdx: selectedSequence,
        sceneIdx: selectedScene,
        setStory,
        storyRef,
        showToast
    });
    const editButton = useRef<HTMLButtonElement | null>(null);
    // The text on screen is about to be replaced, so there is nothing to do to it.
    const isBeingRewritten = useIsSceneBeingWritten(writerBeatKey) && !editor.isEditing;
    const changes = useSceneChanges(
        (prose as { before_edits?: unknown } | null)?.before_edits,
        editor.isEditing ? '' : text
    );
    const hasText = Boolean(text.trim()) || editor.isEditing;
    const { placeRef, notePress } = useKeepsPlace(hasText);

    const tools = (
        <div
            className={`flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3 text-xs ${
                // Done stays in reach from anywhere in a long scene, right under the row of pages.
                editor.isEditing ? 'sticky top-[3.75rem] md:top-7 z-10 bg-surface' : ''
            }`}
        >
            <div className="min-w-0">
                <SceneWritingStatus sceneKey={writerBeatKey} text="Rewriting this scene" />
                <span role="status" className="text-ink-500 empty:hidden">
                    {editor.saveState === 'saved' && 'Saved'}
                    {editor.saveState === 'failed' && (
                        <span className="font-bold text-blush-600">Not saved</span>
                    )}
                </span>
            </div>
            <div className={isBeingRewritten ? 'hidden' : 'flex flex-wrap items-center gap-1.5'}>
                {props.writerSlopAudit && (
                    <SlopAuditButton
                        audit={props.writerSlopAudit}
                        allowlist={story.slop_allowlist}
                        isOpen={props.slopAuditDrawerOpen}
                        onToggle={() => props.setSlopAuditDrawerOpen((open) => !open)}
                    />
                )}
                {changes.available && (
                    <button
                        type="button"
                        data-testid="writer-changes-toggle"
                        aria-pressed={changes.shown}
                        aria-keyshortcuts="E"
                        onClick={changes.toggle}
                        className={changes.shown ? TOOL_ON : TOOL_OFF}
                        title="Show changes (E)"
                    >
                        <Highlighter size={12} aria-hidden="true" className="shrink-0" /> Changes
                    </button>
                )}
                <button
                    ref={editButton}
                    type="button"
                    onClick={() => (editor.isEditing ? editor.close() : editor.open(text))}
                    className={editor.isEditing ? TOOL_ON : TOOL_OFF}
                >
                    {editor.isEditing ? (
                        <Check size={12} aria-hidden="true" className="shrink-0" />
                    ) : (
                        <Edit3 size={12} aria-hidden="true" className="shrink-0" />
                    )}
                    {editor.isEditing ? 'Done' : 'Edit'}
                </button>
            </div>
        </div>
    );

    return (
        <div
            ref={placeRef}
            tabIndex={-1}
            className={props.isVisible ? 'block min-w-0 outline-none' : 'hidden'}
        >
            {hasText ? (
                <div className="min-h-[55vh]">
                    {tools}
                    <SlopAuditDrawer {...props} />
                    <div className="max-w-3xl mx-auto px-5 pt-3 pb-8 flex flex-col gap-6">
                        <SecretLeakBanner
                            story={story}
                            proseEntry={prose as Record<string, unknown> | null}
                            proseText={text}
                            writerBeatKey={writerBeatKey}
                            selectedSequence={selectedSequence}
                            selectedScene={selectedScene}
                            storyRef={storyRef}
                            setStory={setStory}
                            // In the open editor a passage is rewritten in the box itself.
                            handleRewritePassage={editor.isEditing ? undefined : props.handleRewritePassage}
                            onSaveProse={(changed) => editor.replace(changed, text)}
                            showToast={showToast}
                        />
                        {prose?.failed && (
                            <button
                                type="button"
                                onClick={() => props.openCritiqueModal(String(prose.critique || ''))}
                                className="self-start min-h-11 md:min-h-0 text-xs bg-blush-tint border border-blush-edge text-blush-700 hover:bg-blush-tint-strong px-3 py-1 rounded-full font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
                            >
                                <AlertTriangle size={12} aria-hidden="true" /> {CRITIQUE_TITLE}
                            </button>
                        )}
                        <SceneIllustration
                            src={props.loadedImages[picture]}
                            alt={props.sceneTitle}
                            isDrawing={Boolean(props.loadingImages[picture])}
                            isBusy={props.loading}
                            onDraw={() => props.generateSceneImage(selectedSequence, selectedScene)}
                            onDelete={() => props.deleteSceneImage(selectedSequence, selectedScene)}
                        />
                        {editor.isEditing ? (
                            <ProseEditorBox
                                editor={editor}
                                onDone={() => {
                                    editor.close();
                                    editButton.current?.focus();
                                }}
                                selectedSequence={selectedSequence}
                                selectedScene={selectedScene}
                                handleRewritePassage={props.handleRewritePassage}
                                loading={props.loading}
                            />
                        ) : (
                            <PassageSelectionPopover
                                seqIdx={selectedSequence}
                                sceneIdx={selectedScene}
                                text={text}
                                html={formatReaderProse(text)}
                                onSave={(changed) => editor.replace(changed)}
                                onRewrite={props.handleRewritePassage}
                                rewriteDisabled={props.loading}
                                changes={changes.spans}
                                onDoubleClick={() => editor.open(text)}
                            />
                        )}
                    </div>
                </div>
            ) : (
                <SceneWithoutText
                    sceneKey={writerBeatKey}
                    isBusy={props.loading}
                    onWrite={() =>
                        props.handleAutoGenerateScene(selectedSequence, selectedScene, {
                            forceFullRewrite: false
                        })
                    }
                    onKeepDraft={(draft) => {
                        notePress();
                        editor.replace(draft);
                        useSceneWritingStore.getState().clearLeftDraft();
                    }}
                />
            )}
        </div>
    );
}
