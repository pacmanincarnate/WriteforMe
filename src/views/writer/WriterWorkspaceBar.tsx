/**
 * @module views/writer/WriterWorkspaceBar
 * Turns between the scene's plan and its text, and says when the text is behind the plan.
 */

import { SCENE_MOVED_REASON, changedPartNames } from '@/domain/story';
import { countWords } from '@/utils';
import type { WriterProseRecord, WriterProseStaleInfo, WriterViewProps } from './writerTypes';

type WriterWorkspaceBarProps = Pick<
    WriterViewProps,
    | 'setActiveSceneDropdown'
    | 'sceneWorkspaceTab'
    | 'setSceneWorkspaceTab'
    | 'isSceneSplitView'
    | 'setIsSceneSplitView'
    | 'loading'
    | 'handleAutoGenerateScene'
    | 'handleCascadeSceneToProse'
    | 'handleDismissStaleProse'
> & {
    hasSceneProse: boolean;
    currentProseObj: WriterProseRecord | null;
    currentProseRaw: unknown;
    selectedSequence: number;
    selectedScene: number;
};

const STALE_BUTTON =
    'min-h-11 md:min-h-8 px-3 rounded-lg bg-surface hover:bg-lift border border-ember-edge text-xs font-bold text-ink-900 disabled:opacity-50 cursor-pointer transition-colors';

function staleInfoOf(prose: WriterProseRecord | null): WriterProseStaleInfo | null {
    if (!prose?.stale) return null;
    return typeof prose.stale === 'object' ? (prose.stale as WriterProseStaleInfo) : prose.staleInfo || {};
}

/** "The plan changed after this was written: Goal, Setting". */
function staleText({ changedFields, moved_from }: WriterProseStaleInfo): string {
    const names = changedPartNames(changedFields || []);
    const changed = `The plan changed after this was written${names.length ? `: ${names.join(', ')}` : ''}`;
    if (!moved_from) return changed;
    return changedFields?.length ? `${SCENE_MOVED_REASON}. ${changed}` : SCENE_MOVED_REASON;
}

export function WriterWorkspaceBar(props: WriterWorkspaceBarProps) {
    const { currentProseObj, currentProseRaw, isSceneSplitView, loading, selectedSequence, selectedScene } =
        props;
    const stale = props.hasSceneProse ? staleInfoOf(currentProseObj) : null;
    const text =
        typeof currentProseRaw === 'string'
            ? currentProseRaw
            : currentProseObj?.final || currentProseObj?.draft || currentProseObj?.prose || '';
    const words = text ? countWords(text) : 0;

    const tab = (label: string, isOpen: boolean, open: () => void, more = '', note = '') => (
        <button
            type="button"
            aria-pressed={isOpen}
            onClick={() => {
                props.setActiveSceneDropdown(null);
                open();
            }}
            className={`flex-1 lg:flex-none min-h-11 px-4 text-xs font-bold flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                isOpen ? 'text-gold-ink border-gold' : 'text-ink-600 hover:text-ink-900 border-transparent'
            } ${more}`}
        >
            {label}
            {note && <span className="font-normal tabular-nums text-ink-500">{note}</span>}
        </button>
    );
    const show = (pane: string) => () => {
        props.setSceneWorkspaceTab(pane);
        props.setIsSceneSplitView(false);
    };

    return (
        <>
            <div className="px-2 sm:px-3 bg-inset border-b border-edge flex items-stretch">
                {tab('Plan', props.sceneWorkspaceTab === 'blueprint' && !isSceneSplitView, show('blueprint'))}
                {tab(
                    'Text',
                    props.sceneWorkspaceTab === 'manuscript' && !isSceneSplitView,
                    show('manuscript'),
                    '',
                    words ? `${words.toLocaleString('en-US')} words` : ''
                )}
                {tab(
                    'Side by side',
                    isSceneSplitView,
                    () => props.setIsSceneSplitView(true),
                    'hidden lg:flex'
                )}
            </div>

            {stale && (
                <div className="bg-ember-tint border-b border-ember-edge px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-ember-900 animate-fade-in">
                    <p className="min-w-0 flex-1 basis-64 font-semibold break-words">{staleText(stale)}</p>
                    <div className="flex items-center gap-1.5 max-sm:w-full">
                        <button
                            type="button"
                            onClick={() => props.handleCascadeSceneToProse(selectedSequence, selectedScene)}
                            disabled={loading}
                            className={STALE_BUTTON}
                        >
                            Update the text
                        </button>
                        <button
                            type="button"
                            onClick={() =>
                                props.handleAutoGenerateScene(selectedSequence, selectedScene, {
                                    forceFullRewrite: true
                                })
                            }
                            disabled={loading}
                            className={STALE_BUTTON}
                        >
                            Write again
                        </button>
                        <button
                            type="button"
                            onClick={() => props.handleDismissStaleProse(selectedSequence, selectedScene)}
                            className="min-h-11 md:min-h-8 px-3 max-sm:ml-auto rounded-lg text-xs font-bold text-ember-900 hover:bg-ember-edge cursor-pointer transition-colors"
                            title="Keep the text as it is"
                        >
                            Keep it
                        </button>
                    </div>
                </div>
            )}
        </>
    );
}
