/**
 * @module components/cards/CharacterCard
 * Rich character dossier card with Four-Corner dilemma breakdown, portrait controls,
 * and Breeze 2 7-dimension voice profile + reference transcript inspection.
 */

import { FileText, MessageSquare } from '@/components/icons';
import { type AudioStoryLike, type VoiceCastMember } from '@/domain/audio';
import { parseMarkdown } from '@/utils';
import { EditButton } from '../common/EditButton';
import { CharacterStoryPulse } from './CharacterStoryPulse';
import { READER_SECTION_TITLES, type ReaderSectionId } from './characterReaderSections';
import { CharacterCardAudioControls } from './CharacterCardAudioControls';
import { CharacterCardDilemma } from './CharacterCardDilemma';
import { CharacterCardHeader } from './CharacterCardHeader';

export interface CharacterCardCharacter extends VoiceCastMember {
    role?: string;
    aliases?: string[];
    summary?: string;
    why_it_makes_sense?: string;
    what_it_costs_them?: string;
    way_of_living?: string;
    why_it_is_appealing?: string;
    shared_outlook?: string;
    why_they_are_tempting?: string;
    the_hidden_trap?: string;
    how_they_ended_up?: string;
    human_sympathy?: string;
    the_wake_up_call?: string;
    audio_voice_id?: string;
    voice_sample?: string;
    vocal_cadence?: string;
    voice_seed?: number;
    details?: {
        appearance?: string;
        story_events?: string;
        history?: string;
        deep_profile?: string;
        [key: string]: unknown;
    };
}


const READ_BUTTON_CLASS =
    'text-xs font-semibold text-ink-700 hover:text-ink-900 flex items-center gap-2 px-4 py-2.5 bg-mist-50 rounded-xl border border-edge-strong hover:bg-wash transition-colors';


export interface CharacterCardProps {
    c: CharacterCardCharacter | null;
    story?: (AudioStoryLike & Record<string, unknown>) | null;
    onEdit?: (fieldPath: string, label: string, currentValue?: string) => void;
    /** Navigates to another studio view (e.g. `dashboard`, `relationships`). */
    onNavigateView?: (viewId: string) => void;
    /** Saves a short field edited in place on the card (name, role, corner role). */
    onEditInline?: (fieldPath: string, value: string) => void;
    /** Opens this character in the large reader, on the given tab when one is named. */
    onRead?: (section?: ReaderSectionId) => void;
    onAuditionVoice?: (
        char: CharacterCardCharacter,
        opts?: { forceRecalibrate?: boolean }
    ) => void;
    onRecalibrateVoice?: (char: CharacterCardCharacter) => void;
    onRerollVoiceSeed?: (char: CharacterCardCharacter) => void;
    isAuditioningVoice?: boolean;
    isAnyAudioPlaying?: boolean;
    stopAllAudioPlayback?: () => void;
    portraitSrc?: string | null;
    portraitLoading?: boolean;
    onGeneratePortrait?: (char: CharacterCardCharacter) => void;
    onUploadPortrait?: (char: CharacterCardCharacter, file: File) => void;
    onRemovePortrait?: (char: CharacterCardCharacter) => void;
}

export function CharacterCard({
    c,
    story,
    onEdit,
    onNavigateView,
    onEditInline,
    onRead,
    onAuditionVoice,
    onRecalibrateVoice,
    onRerollVoiceSeed,
    isAuditioningVoice = false,
    isAnyAudioPlaying = false,
    stopAllAudioPlayback,
    portraitSrc,
    portraitLoading = false,
    onGeneratePortrait,
    onUploadPortrait,
    onRemovePortrait
}: CharacterCardProps) {
    const hasSheet = typeof c?.details?.sheet === 'string' && Boolean(c.details.sheet);
    if (!c) return null;

    return (
        <div className="bg-surface rounded-2xl border border-edge overflow-hidden shadow-sm hover:shadow-md transition-all">
            <CharacterCardHeader
                c={c}
                onEdit={onEdit}
                onEditInline={onEditInline}
                onRead={onRead}
                onRemovePortrait={onRemovePortrait}
                onGeneratePortrait={onGeneratePortrait}
                onUploadPortrait={onUploadPortrait}
                portraitSrc={portraitSrc}
                portraitLoading={portraitLoading}
            />

            <div className="p-5 space-y-4">
                <CharacterCardDilemma
                    c={c}
                    onEdit={onEdit}
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-inset p-5 rounded-xl border border-edge-strong">
                        <div className="flex justify-between items-center gap-2 mb-1.5">
                            <div className="text-xs text-ink-500 font-bold uppercase tracking-wider font-mono">
                                Current Status &amp; Arc
                            </div>
                            {onEdit && (
                                <EditButton
                                    className="p-1.5 min-w-7 min-h-7 shrink-0"
                                    title="Status"
                                    value={c.details?.story_events}
                                    onSave={() =>
                                        onEdit(
                                            'details.story_events',
                                            'Status',
                                            c.details?.story_events
                                        )
                                    }
                                />
                            )}
                        </div>
                        <div className="text-xs text-ink-800 leading-relaxed whitespace-pre-wrap">
                            {c.details?.story_events || 'Active in story world.'}
                        </div>
                    </div>

                    <div className="bg-inset p-5 rounded-xl border border-edge-strong">
                        <div className="flex justify-between items-center gap-2 mb-1.5">
                            <div className="text-xs text-ink-500 font-bold uppercase tracking-wider font-mono">
                                Core Yearning &amp; Motivation
                            </div>
                            {onEdit && (
                                <EditButton
                                    className="p-1.5 min-w-7 min-h-7 shrink-0"
                                    title="Yearning & Motivation"
                                    value={c.core_desire}
                                    onSave={() =>
                                        onEdit(
                                            'core_desire',
                                            'Yearning & Motivation',
                                            c.core_desire
                                        )
                                    }
                                />
                            )}
                        </div>
                        <div className="text-xs text-ink-800 leading-relaxed">
                            {c.core_desire || 'Quiet yearning yet to unfold.'}
                        </div>
                    </div>

                    <div className="bg-inset p-5 rounded-xl border border-edge-strong md:col-span-2">
                        <div className="flex justify-between items-center gap-2 mb-1.5">
                            <div className="text-xs text-ink-500 font-bold uppercase tracking-wider font-mono">
                                Safety Habit / Core Flaw
                            </div>
                            {onEdit && (
                                <EditButton
                                    className="p-1.5 min-w-7 min-h-7 shrink-0"
                                    title="Safety Habit / Core Flaw"
                                    value={c.core_flaw}
                                    onSave={() =>
                                        onEdit(
                                            'core_flaw',
                                            'Safety Habit / Core Flaw',
                                            c.core_flaw
                                        )
                                    }
                                />
                            )}
                        </div>
                        <div className="text-xs text-ink-800 leading-relaxed">
                            {c.core_flaw || 'Click edit to define safety habit / core flaw.'}
                        </div>
                    </div>
                </div>

                {c.details?.appearance && (
                    <div className="bg-inset p-4 rounded-xl border border-edge-strong">
                        <div className="flex justify-between items-center gap-2 mb-1">
                            <div className="text-xs text-ink-500 font-bold uppercase tracking-wider font-mono">
                                Physical Appearance
                            </div>
                            {onEdit && (
                                <EditButton
                                    className="p-1.5 min-w-7 min-h-7 shrink-0"
                                    title="Physical Appearance"
                                    value={c.details?.appearance}
                                    onSave={() =>
                                        onEdit(
                                            'details.appearance',
                                            'Physical Appearance',
                                            c.details?.appearance || ''
                                        )
                                    }
                                />
                            )}
                        </div>
                        <div className="text-xs text-ink-700 leading-relaxed whitespace-pre-wrap">
                            {c.details.appearance}
                            {c.human_sympathy && (
                                <div className="p-2.5 bg-surface/80 rounded-lg border border-edge md:col-span-2">
                                    <div className="flex justify-between items-center mb-0.5">
                                        <strong className="text-[0.625rem] font-mono uppercase text-ink-500">
                                            Human Sympathy:
                                        </strong>
                                        {onEdit && (
                                            <EditButton
                                                className="p-1 min-w-6 min-h-6 shrink-0"
                                                title="Human Sympathy"
                                                value={c.human_sympathy}
                                                onSave={() =>
                                                    onEdit(
                                                        'human_sympathy',
                                                        'Human Sympathy',
                                                        c.human_sympathy || ''
                                                    )
                                                }
                                            />
                                        )}
                                    </div>
                                    <span className="text-ink-800 leading-snug">
                                        {c.human_sympathy}
                                    </span>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {c.details?.history && (
                    <div className="bg-inset p-5 rounded-xl border border-edge-strong">
                        <div className="flex justify-between items-center gap-2 mb-1">
                            <div className="text-xs text-ink-500 font-bold uppercase tracking-wider font-mono">
                                {READER_SECTION_TITLES.history}
                            </div>
                            {onEdit && (
                                <EditButton
                                    className="p-1.5 min-w-7 min-h-7 shrink-0"
                                    title="History"
                                    value={c.details?.history}
                                    onSave={() =>
                                        onEdit('details.history', 'History', c.details?.history)
                                    }
                                />
                            )}
                        </div>
                        <div
                            className="text-xs text-ink-700 leading-relaxed prose max-w-none"
                            dangerouslySetInnerHTML={{ __html: parseMarkdown(c.details.history) }}
                        />
                    </div>
                )}

                <CharacterCardAudioControls
                    c={c}
                    story={story}
                    onEdit={onEdit}
                    onEditInline={onEditInline}
                    onAuditionVoice={onAuditionVoice}
                    onRecalibrateVoice={onRecalibrateVoice}
                    onRerollVoiceSeed={onRerollVoiceSeed}
                    isAuditioningVoice={isAuditioningVoice}
                    isAnyAudioPlaying={isAnyAudioPlaying}
                    stopAllAudioPlayback={stopAllAudioPlayback}
                />

                {c.voice_sample && (
                    <div className="bg-ember-tint p-5 rounded-xl border border-ember-edge italic text-ember-950 text-xs font-serif leading-relaxed">
                        <span className="text-xs not-italic font-bold font-mono text-gold-ink uppercase mr-1.5 block mb-0.5">
                            Dialogue Sample (Interview Excerpt):
                        </span>
                        &quot;{c.voice_sample}&quot;
                    </div>
                )}

                <CharacterStoryPulse c={c} story={story} onNavigateView={onNavigateView} />

                {onRead && (hasSheet || c.details?.deep_profile) && (
                    <div className="pt-2 border-t border-edge-soft flex flex-wrap gap-2">
                        {hasSheet && (
                            <button type="button" onClick={() => onRead('sheet')} className={READ_BUTTON_CLASS}>
                                <FileText size={12} /> {READER_SECTION_TITLES.sheet}
                            </button>
                        )}
                        {c.details?.deep_profile && (
                            <button type="button" onClick={() => onRead('interview')} className={READ_BUTTON_CLASS}>
                                <MessageSquare size={12} /> {READER_SECTION_TITLES.interview}
                            </button>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
