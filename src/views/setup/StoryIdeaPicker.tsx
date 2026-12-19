/**
 * @module views/setup/StoryIdeaPicker
 * Story Ideas trigger and 6-card ReaderDialog on the New Story page, dealing
 * genre-coherent story premises and splitting the chosen idea into Concept and Author's Note.
 */

import { useState } from 'react';
import {
    ArrowRight,
    ChevronDown,
    ChevronRight,
    ReaderDialog,
    Shuffle,
    Sparkles
} from '@/components';
import { STORY_IDEAS_TITLE, type PremiseGenreName } from '@/config';
import {
    availablePremiseGenres,
    dealStoryPremises,
    type StoryPremiseIdea
} from '@/domain/story';

export interface StoryIdeaPickerProps {
    writingMode: string;
    contentPreset?: string;
    onPick: (pick: { title: string; concept: string; authorNote: string }) => void;
}

const IDEAS_PER_DEAL = 6;

export function StoryIdeaPicker({ writingMode, contentPreset, onPick }: StoryIdeaPickerProps) {
    const [open, setOpen] = useState(false);
    const [selectedGenre, setSelectedGenre] = useState<PremiseGenreName | ''>('');
    const [ideas, setIdeas] = useState<StoryPremiseIdea[]>([]);

    const genreChoices = availablePremiseGenres(contentPreset);
    const activeGenre: PremiseGenreName | '' =
        selectedGenre && genreChoices.includes(selectedGenre) ? selectedGenre : '';

    const deal = (genre: PremiseGenreName | '') => {
        setIdeas(dealStoryPremises(IDEAS_PER_DEAL, { genre, writingMode, contentPreset }));
    };

    const handleOpen = () => {
        deal(activeGenre);
        setOpen(true);
    };

    return (
        <>
            <button
                type="button"
                data-testid="story-idea-trigger"
                aria-haspopup="dialog"
                onClick={handleOpen}
                className="w-full mb-4 bg-surface border border-edge-strong rounded-xl p-3.5 text-xs max-xl:text-base text-ink-700 text-left focus:border-gold outline-none cursor-pointer hover:bg-lift transition-colors shadow-2xs font-medium flex items-center justify-between gap-3"
            >
                <span className="min-w-0 flex items-center gap-2">
                    <Sparkles size={15} className="shrink-0 text-gold-ink" />
                    <span className="min-w-0 truncate">Need Inspiration? Browse Story Ideas</span>
                </span>
                <ChevronRight size={15} className="shrink-0 text-ink-400" />
            </button>

            {open && (
                <ReaderDialog
                    className="story-idea-dialog"
                    label={STORY_IDEAS_TITLE}
                    noun="idea"
                    title={STORY_IDEAS_TITLE}
                    onClose={() => setOpen(false)}
                    bar={
                        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-edge px-4 md:px-6 py-3">
                            <div className="relative flex-1 min-w-44 sm:max-w-xs">
                                <select
                                    data-testid="story-idea-genre"
                                    aria-label="Genre filter"
                                    value={activeGenre}
                                    onChange={(e) => {
                                        const next = e.target.value as PremiseGenreName | '';
                                        setSelectedGenre(next);
                                        deal(next);
                                    }}
                                    className="w-full min-h-11 bg-surface border border-edge-strong rounded-xl px-3.5 pr-9 text-sm font-medium text-ink-800 focus:border-gold outline-none appearance-none cursor-pointer hover:bg-lift transition-colors"
                                >
                                    <option value="">All Genres</option>
                                    {genreChoices.map((genre) => (
                                        <option key={genre} value={genre}>
                                            {genre}
                                        </option>
                                    ))}
                                </select>
                                <ChevronDown
                                    size={15}
                                    className="absolute right-3 top-1/2 -mt-2 text-ink-400 pointer-events-none"
                                />
                            </div>
                            <button
                                type="button"
                                data-testid="story-idea-shuffle"
                                onClick={() => deal(activeGenre)}
                                className="min-h-11 px-4 py-2 rounded-xl bg-btn hover:bg-btn-hover text-btn-ink font-semibold text-sm inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0"
                            >
                                <Shuffle size={15} />
                                <span>Deal New Ideas</span>
                            </button>
                        </div>
                    }
                >
                    <div className="flex-1 min-w-0 overflow-y-auto p-4 md:p-6">
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {ideas.map((idea) => (
                                <button
                                    key={idea.id}
                                    type="button"
                                    data-testid="story-idea-card"
                                    onClick={() => {
                                        onPick({
                                            title: idea.title,
                                            concept: idea.conceptText,
                                            authorNote: idea.authorNoteText
                                        });
                                        setOpen(false);
                                    }}
                                    className="group text-left bg-surface border border-edge-strong hover:border-gold hover:bg-lift rounded-2xl p-4 md:p-5 flex flex-col gap-3 transition-all cursor-pointer shadow-2xs focus:outline-none focus:ring-2 focus:ring-gold/40"
                                >
                                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                                        <span className="min-w-0 break-words font-mono text-xs font-bold uppercase tracking-wider text-gold-ink">
                                            {idea.subGenre}
                                            {idea.isCrossGenre ? ` · ${idea.genre}` : ''}
                                        </span>
                                        <span className="min-w-0 break-words text-xs text-ink-500">
                                            {idea.moodShade}, {idea.primaryMood.toLowerCase()}
                                        </span>
                                    </div>

                                    <h3
                                        data-testid="story-idea-title"
                                        className="font-serif text-lg font-bold text-ink-900 leading-snug break-words"
                                    >
                                        {idea.title}
                                    </h3>

                                    <p className="text-sm text-ink-700 leading-relaxed text-pretty break-words">
                                        {idea.conceptText}
                                    </p>

                                    <div className="mt-auto pt-3 border-t border-edge space-y-1.5">
                                        <div className="text-xs font-semibold text-ink-700 break-words">
                                            {idea.voiceSummary}
                                        </div>
                                        <p className="text-xs text-ink-500 leading-relaxed text-pretty break-words">
                                            {idea.craftHint}
                                        </p>
                                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                                            <span className="min-w-0 break-words text-ink-500">
                                                {idea.pov && idea.tense
                                                    ? `${idea.pov} · ${idea.tense} tense`
                                                    : ''}
                                            </span>
                                            <span className="inline-flex items-center gap-1 font-semibold text-gold-ink group-hover:translate-x-0.5 transition-transform shrink-0">
                                                <span>Use idea</span>
                                                <ArrowRight size={13} />
                                            </span>
                                        </div>
                                    </div>
                                </button>
                            ))}
                        </div>
                    </div>
                </ReaderDialog>
            )}
        </>
    );
}
