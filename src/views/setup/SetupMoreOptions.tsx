/**
 * @module views/setup/SetupMoreOptions
 * Everything on New Story that already has a good answer, folded under one row that names what the
 * author changed.
 */

import { FoldedSection, MenuField, WRITING_MODE_ICONS } from '@/components';
import {
    STORY_FORM_TITLE,
    WRITING_MODE_LABELS,
    WRITING_MODE_ORDER,
    WRITING_MODE_TITLE,
    writingModeId,
    type WritingModeId
} from '@/config';
import {
    CONTENT_LEVEL_NAMES,
    CONTENT_PRESETS,
    describeSetupPicks,
    STORY_FORM_AUTO,
    type ContentPreset
} from '@/domain/story';
import { storyFormById } from '@/services/storage';
import { ContentDialSelect } from './ContentDialSelect';
import { SetupLore, type SetupLoreProps } from './SetupLore';
import { StoryFormField } from './StoryFormPicker';

/** How each mode sounds; the one place the three are told apart. */
const WRITING_MODE_BLURBS: Record<WritingModeId, string> = {
    novel: 'One narrator reads it all',
    full_cast: 'Characters voice their own lines',
    audio_drama: 'A script for a cast and narrator'
};

const FIELD =
    'w-full min-h-11 bg-surface border border-edge-strong rounded-xl p-3 text-sm max-md:text-base text-ink-900 focus:border-gold outline-none shadow-2xs placeholder:text-ink-400';

type SeriesChoice = 'standalone' | 'series' | 'serial';
const SERIES_NAMES: Record<SeriesChoice, string> = {
    standalone: 'Standalone book',
    series: 'First book of a series',
    serial: 'Serial'
};
const SERIES_CHOICES: Record<SeriesChoice, string> = {
    standalone: SERIES_NAMES.standalone,
    series: `${SERIES_NAMES.series}: leaves threads for later books`,
    serial: `${SERIES_NAMES.serial}: ongoing arcs, released in episodes`
};

export interface SetupMoreOptionsProps extends SetupLoreProps {
    inputAuthorNote: string;
    setInputAuthorNote: (note: string) => void;
    inputSeriesOpener?: boolean;
    setInputSeriesOpener?: (opener: boolean) => void;
    inputSeriesTitle?: string;
    setInputSeriesTitle?: (title: string) => void;
    inputSerial?: boolean;
    setInputSerial?: (serial: boolean) => void;
    inputSerialRotation?: 'anchored' | 'ensemble';
    setInputSerialRotation?: (rotation: 'anchored' | 'ensemble') => void;
    inputWritingMode: string;
    setInputWritingMode: (mode: string) => void;
    inputContentPreset?: string;
    setInputContentPreset?: (preset: string) => void;
    inputStoryForm?: string;
    setInputStoryForm?: (formId: string) => void;
}

function WritingModePicker({ value, onChange }: { value: string; onChange: (mode: string) => void }) {
    return (
        <div role="radiogroup" aria-label={WRITING_MODE_TITLE} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {WRITING_MODE_ORDER.map((mode) => {
                const picked = writingModeId(value) === mode;
                const Icon = WRITING_MODE_ICONS[mode];
                return (
                    <button
                        key={mode}
                        type="button"
                        role="radio"
                        aria-checked={picked}
                        onClick={() => onChange(mode)}
                        className={`flex flex-col p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                            picked
                                ? 'bg-surface border-gold ring-1 ring-gold/40'
                                : 'bg-surface border-edge-strong hover:bg-lift'
                        }`}
                    >
                        <span className="flex items-center gap-2 text-sm font-bold text-ink-900">
                            <Icon size={16} className={picked ? 'text-gold-ink' : 'text-ink-400'} />
                            {WRITING_MODE_LABELS[mode]}
                        </span>
                        <span className="block mt-1 text-xs text-ink-500 text-pretty">
                            {WRITING_MODE_BLURBS[mode]}
                        </span>
                    </button>
                );
            })}
        </div>
    );
}

export function SetupMoreOptions(props: SetupMoreOptionsProps) {
    const { inputAuthorNote, inputContentPreset = '', inputStoryForm = '', inputWritingMode } = props;
    const { setInputSeriesOpener, setInputSerial, setInputSerialRotation } = props;
    const series: SeriesChoice = props.inputSerial ? 'serial' : props.inputSeriesOpener ? 'series' : 'standalone';
    const mode = writingModeId(inputWritingMode);
    const contentLevel = CONTENT_PRESETS[inputContentPreset as ContentPreset];

    const summary = describeSetupPicks({
        writingMode: mode === 'novel' ? '' : WRITING_MODE_LABELS[mode],
        storyForm:
            inputStoryForm && inputStoryForm !== STORY_FORM_AUTO
                ? (storyFormById(inputStoryForm)?.name ?? STORY_FORM_TITLE)
                : '',
        authorNote: Boolean(inputAuthorNote.trim()),
        series: series === 'standalone' ? '' : SERIES_NAMES[series],
        content: contentLevel === undefined ? '' : `${CONTENT_LEVEL_NAMES[contentLevel]} content`,
        documents: props.importedLoreFiles.length
    });

    return (
        <FoldedSection title="More options" summary={summary} className="mb-6 text-left">
            <WritingModePicker value={inputWritingMode} onChange={props.setInputWritingMode} />
            <div className="space-y-3">
                {props.setInputStoryForm && (
                    <StoryFormField value={inputStoryForm} onChange={props.setInputStoryForm} />
                )}
                {props.setInputContentPreset && (
                    <ContentDialSelect value={inputContentPreset} onChange={props.setInputContentPreset} />
                )}
                {setInputSeriesOpener && (
                    <MenuField
                        name="Series"
                        value={series}
                        onChange={(picked) => {
                            setInputSeriesOpener(picked === 'series');
                            setInputSerial?.(picked === 'serial');
                        }}
                    >
                        <option value="standalone">{SERIES_CHOICES.standalone}</option>
                        <option value="series">{SERIES_CHOICES.series}</option>
                        {setInputSerial && <option value="serial">{SERIES_CHOICES.serial}</option>}
                    </MenuField>
                )}
                {series === 'serial' && setInputSerialRotation && (
                    <MenuField
                        name="Cast rotation"
                        value={props.inputSerialRotation || 'anchored'}
                        onChange={(picked) => setInputSerialRotation(picked === 'ensemble' ? 'ensemble' : 'anchored')}
                    >
                        <option value="anchored">The lead is in every arc, the rest of the cast rotates</option>
                        <option value="ensemble">Anyone can sit an arc out, the lead included</option>
                    </MenuField>
                )}
                {series !== 'standalone' && (
                    <input
                        type="text"
                        aria-label="Series title"
                        className={FIELD}
                        placeholder="Series title (optional)"
                        value={props.inputSeriesTitle || ''}
                        onChange={(e) => props.setInputSeriesTitle?.(e.target.value)}
                    />
                )}
                <label className="block text-xs font-bold text-ink-700">
                    Author's note
                    <textarea
                        className={`${FIELD} mt-1.5 h-24 font-normal leading-relaxed`}
                        placeholder="e.g. Keep the tension high and the protagonist sarcastic"
                        value={inputAuthorNote}
                        onChange={(e) => props.setInputAuthorNote(e.target.value)}
                    />
                </label>
                <SetupLore
                    importedLoreFiles={props.importedLoreFiles}
                    importingLore={props.importingLore}
                    isDraggingSetupLore={props.isDraggingSetupLore}
                    setIsDraggingSetupLore={props.setIsDraggingSetupLore}
                    loreInputRef={props.loreInputRef}
                    handleLoreImport={props.handleLoreImport}
                    handleUpdateLoreFile={props.handleUpdateLoreFile}
                    handleRemoveLoreFile={props.handleRemoveLoreFile}
                    clearImportedLore={props.clearImportedLore}
                    loading={props.loading}
                />
            </div>
        </FoldedSection>
    );
}
