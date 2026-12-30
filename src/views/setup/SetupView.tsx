/**
 * @module views/setup/SetupView
 * New Story: a title, what the story is about and how long it is, then Create Story or Autopilot.
 * Everything else has a default and waits under More Options.
 */

import { useRef, useState } from 'react';
import { Feather, MenuField, Square } from '@/components';
import { VIEW_LABELS } from '@/config';
import { LENGTH_CONTROL, type PremiseStyleSeed } from '@/domain/story';
import { useIdeaPick, type MainServiceSource, type StoryStart } from '@/hooks';
import { SetupMoreOptions, type SetupMoreOptionsProps } from './SetupMoreOptions';
import { mainServiceNeedsKey, SetupService } from './SetupService';
import { StoryIdeaPicker } from './StoryIdeaPicker';
import { WordCountField } from './WordCountField';

export interface SetupViewProps extends SetupMoreOptionsProps {
    /** The model settings, to ask for the main service's key here. Optional so older callers still fit. */
    mainService?: MainServiceSource;
    inputTitle: string;
    setInputTitle: (title: string) => void;
    inputConcept: string;
    setInputConcept: (concept: string) => void;
    inputBookType: string;
    setInputBookType: (bookType: string) => void;
    inputCustomWords: number;
    setInputCustomWords: (words: number) => void;
    inputStyleSeed?: PremiseStyleSeed | null;
    setInputStyleSeed?: (seed: PremiseStyleSeed | null) => void;
    continuousAutopilot: boolean;
    initStory: (
        isAutopilotOrEvent?: boolean,
        options?: Record<string, unknown>
    ) => void | Promise<void>;
    handleAutopilot: (options?: Record<string, unknown>) => void | Promise<void>;
}

export function SetupView(props: SetupViewProps) {
    const { mainService, inputTitle, inputConcept, inputAuthorNote, inputBookType } = props;
    const { importingLore, loading, continuousAutopilot } = props;
    const [asksFor, setAsksFor] = useState<'key' | 'concept' | null>(null);
    const keyInput = useRef<HTMLInputElement>(null);
    const conceptInput = useRef<HTMLTextAreaElement>(null);

    const fill = ({ title, concept, authorNote, styleSeed }: StoryStart): void => {
        props.setInputTitle(title);
        props.setInputConcept(concept);
        props.setInputAuthorNote(authorNote);
        props.setInputStyleSeed?.(styleSeed ?? null);
    };
    const pickIdea = useIdeaPick(
        {
            title: inputTitle,
            concept: inputConcept,
            authorNote: inputAuthorNote,
            styleSeed: props.inputStyleSeed ?? null
        },
        fill
    );

    /** Starts, or goes to the field that is still needed. */
    const start = (run: () => void): void => {
        const missing = mainService && mainServiceNeedsKey(mainService) ? 'key' : inputConcept.trim() ? null : 'concept';
        setAsksFor(missing);
        if (missing === 'key') keyInput.current?.focus();
        else if (missing === 'concept') conceptInput.current?.focus();
        else run();
    };
    const lacksConcept = asksFor === 'concept' && !inputConcept.trim();

    return (
        <div className="max-w-xl mx-auto py-6 md:py-12 animate-fade-in">
            <h1 className="text-3xl font-bold font-serif text-ink-900 mb-6 tracking-tight">{VIEW_LABELS.setup}</h1>

            {mainService && (
                <SetupService source={mainService} isAsked={asksFor === 'key'} keyInputRef={keyInput} />
            )}

            <input
                aria-label="Title"
                className="w-full bg-surface border border-edge-strong rounded-xl p-4 mb-3 focus:ring-2 focus:ring-gold/40 focus:border-gold outline-none font-bold text-ink-900 shadow-2xs placeholder:text-ink-400 placeholder:font-normal font-serif text-lg"
                placeholder="Title (optional)"
                value={inputTitle}
                onChange={(e) => props.setInputTitle(e.target.value)}
            />

            <textarea
                ref={conceptInput}
                aria-label="Concept"
                aria-invalid={lacksConcept}
                aria-describedby={lacksConcept ? 'setup-concept-needed' : undefined}
                className={`w-full bg-surface border rounded-xl p-4 h-44 focus:ring-2 outline-none text-ink-900 shadow-2xs placeholder:text-ink-400 text-base leading-relaxed ${
                    lacksConcept
                        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-400/40'
                        : 'border-edge-strong focus:border-gold focus:ring-gold/40'
                }`}
                placeholder="What is the story about? A sentence is enough, e.g. In a city where magic costs memories, a thief forgets who hired her."
                value={inputConcept}
                onChange={(e) => props.setInputConcept(e.target.value)}
            />
            <div className="mb-3 flex items-center justify-between gap-3">
                <p id="setup-concept-needed" role="alert" className="text-xs text-blush-700">
                    {lacksConcept && 'A story needs a concept first'}
                </p>
                <StoryIdeaPicker
                    writingMode={props.inputWritingMode}
                    contentPreset={props.inputContentPreset}
                    onPick={pickIdea}
                />
            </div>

            <div className="mb-3 flex gap-2 items-stretch">
                <div className="flex-1 min-w-0">
                    <MenuField
                        name="Length"
                        value={inputBookType}
                        onChange={(picked) => {
                            const preset = LENGTH_CONTROL.BOOK_TYPES[picked];
                            props.setInputBookType(picked);
                            if (preset) props.setInputCustomWords(preset.words);
                        }}
                    >
                        {Object.entries(LENGTH_CONTROL.BOOK_TYPES).map(([id, { label, words }]) => (
                            <option key={id} value={id}>
                                {label}, about {words.toLocaleString()} words
                            </option>
                        ))}
                        <option value="custom">Custom length</option>
                    </MenuField>
                </div>
                {inputBookType === 'custom' && (
                    <WordCountField value={props.inputCustomWords} onChange={props.setInputCustomWords} />
                )}
            </div>

            <SetupMoreOptions {...props} />

            <div className="flex gap-3">
                <button
                    type="button"
                    onClick={() => start(() => void props.initStory(false, { fromSetup: true }))}
                    disabled={loading || importingLore}
                    className="flex-1 min-h-12 px-3 bg-surface border border-edge-300 hover:border-stone-400 text-ink-900 rounded-xl font-bold transition-colors shadow-2xs hover:bg-lift disabled:opacity-50 cursor-pointer"
                >
                    Create Story
                </button>
                <button
                    type="button"
                    onClick={() =>
                        continuousAutopilot
                            ? void props.handleAutopilot({ fromSetup: true })
                            : start(() => void props.handleAutopilot({ fromSetup: true }))
                    }
                    disabled={!continuousAutopilot && (loading || importingLore)}
                    className={`flex-1 min-h-12 px-3 rounded-xl font-bold transition-colors shadow-md flex items-center justify-center gap-2 cursor-pointer ${
                        continuousAutopilot
                            ? 'bg-blush-tint border border-blush-edge text-blush-800 hover:bg-blush-tint-strong'
                            : 'bg-btn hover:bg-btn-hover text-btn-ink disabled:opacity-50'
                    }`}
                >
                    {continuousAutopilot ? (
                        <>
                            <Square className="text-blush-600 fill-current" size={14} /> Stop Autopilot
                        </>
                    ) : (
                        <>
                            <Feather size={18} className="text-btn-accent" /> Start Autopilot
                        </>
                    )}
                </button>
            </div>
        </div>
    );
}
