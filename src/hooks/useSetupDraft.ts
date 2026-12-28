/**
 * @module hooks/useSetupDraft
 * The unsaved Setup form (title, concept, author note, writing mode, book type, custom word
 * target, and the series option). Each field is restored from localStorage on load and written back as it changes, so a
 * half-typed concept survives a reload. Extracted from the legacy shell in Phase 7.
 */

import { useCallback, useEffect, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { STORAGE_KEYS, writingModeId, type WritingModeId } from '@/config';
import { STORY_FORM_AUTO } from '@/domain/story/formChoice';
import { CONTENT_PRESETS, type ContentPreset } from '@/domain/story/contentDial';
import type { PremiseStyleSeed } from '@/domain/story/premiseGenerator';
import { safeLocalStorageSet } from '@/utils';

export const SETUP_DRAFT_STORAGE_KEYS = {
    title: STORAGE_KEYS.draftTitle,
    concept: STORAGE_KEYS.draftConcept,
    authorNote: STORAGE_KEYS.draftAuthorNote,
    writingMode: STORAGE_KEYS.draftWritingMode,
    bookType: STORAGE_KEYS.draftBookType,
    customWords: STORAGE_KEYS.draftCustomWords,
    seriesOpener: STORAGE_KEYS.draftSeriesOpener,
    seriesTitle: STORAGE_KEYS.draftSeriesTitle,
    serial: STORAGE_KEYS.draftSerial,
    serialRotation: STORAGE_KEYS.draftSerialRotation,
    contentPreset: STORAGE_KEYS.draftContentPreset,
    storyForm: STORAGE_KEYS.draftStoryForm,
    styleSeed: STORAGE_KEYS.draftStyleSeed
} as const;

export type SetupWritingMode = WritingModeId;
export type SetupSerialRotation = 'anchored' | 'ensemble';
/** The content dial preset picked for the new story; '' leaves the story without a dial. */
export type SetupContentPreset = ContentPreset | '';

const asContentPreset = (value: string): SetupContentPreset => (value in CONTENT_PRESETS ? (value as ContentPreset) : '');

export const DEFAULT_SETUP_BOOK_TYPE = 'popular';
export const DEFAULT_SETUP_CUSTOM_WORDS = 80000;
export const DEFAULT_SETUP_STORY_FORM = STORY_FORM_AUTO;
const MIN_SETUP_CUSTOM_WORDS = 1000;

export interface UseSetupDraftResult {
    inputTitle: string;
    setInputTitle: Dispatch<SetStateAction<string>>;
    inputConcept: string;
    setInputConcept: Dispatch<SetStateAction<string>>;
    inputAuthorNote: string;
    setInputAuthorNote: Dispatch<SetStateAction<string>>;
    inputWritingMode: SetupWritingMode;
    setInputWritingMode: Dispatch<SetStateAction<SetupWritingMode>>;
    inputBookType: string;
    setInputBookType: Dispatch<SetStateAction<string>>;
    inputCustomWords: number;
    setInputCustomWords: Dispatch<SetStateAction<number>>;
    /** True when the new story is planned as Book 1 of a series. */
    inputSeriesOpener: boolean;
    setInputSeriesOpener: Dispatch<SetStateAction<boolean>>;
    inputSeriesTitle: string;
    setInputSeriesTitle: Dispatch<SetStateAction<string>>;
    /** True when the new story is a serial: ongoing arcs released in episodes. */
    inputSerial: boolean;
    setInputSerial: Dispatch<SetStateAction<boolean>>;
    /** Cast rotation for a serial: the lead stays in every arc, or anyone may sit one out. */
    inputSerialRotation: SetupSerialRotation;
    setInputSerialRotation: Dispatch<SetStateAction<SetupSerialRotation>>;
    inputContentPreset: SetupContentPreset;
    setInputContentPreset: (preset: string) => void;
    /** The id of the story form picked from the bank; 'auto' lets the AI choose during initialization. */
    inputStoryForm: string;
    setInputStoryForm: Dispatch<SetStateAction<string>>;
    /** Structured narration/tone seed transferred from a picked Story Idea. */
    inputStyleSeed: PremiseStyleSeed | null;
    setInputStyleSeed: Dispatch<SetStateAction<PremiseStyleSeed | null>>;
    /** Puts every field back to its default and removes the stored draft. */
    resetSetupDraftFields: () => void;
}

function readDraftString(key: string, fallback = ''): string {
    try {
        return localStorage.getItem(key) || fallback;
    } catch {
        return fallback;
    }
}

function readDraftWritingMode(): SetupWritingMode {
    return writingModeId(readDraftString(SETUP_DRAFT_STORAGE_KEYS.writingMode));
}

function readDraftCustomWords(): number {
    const parsed = parseInt(readDraftString(SETUP_DRAFT_STORAGE_KEYS.customWords), 10);
    return Number.isFinite(parsed) && parsed >= MIN_SETUP_CUSTOM_WORDS ? parsed : DEFAULT_SETUP_CUSTOM_WORDS;
}

/** Stores a text field, or removes its key when the field is empty. */
function persistDraftText(key: string, value: string): void {
    try {
        if (value) safeLocalStorageSet(key, value);
        else localStorage.removeItem(key);
    } catch {
        // Storage unavailable; the draft just will not survive a reload.
    }
}

export function useSetupDraft(): UseSetupDraftResult {
    const [inputTitle, setInputTitle] = useState(() => readDraftString(SETUP_DRAFT_STORAGE_KEYS.title));
    const [inputConcept, setInputConcept] = useState(() => readDraftString(SETUP_DRAFT_STORAGE_KEYS.concept));
    const [inputAuthorNote, setInputAuthorNote] = useState(() =>
        readDraftString(SETUP_DRAFT_STORAGE_KEYS.authorNote)
    );
    const [inputWritingMode, setInputWritingMode] = useState<SetupWritingMode>(readDraftWritingMode);
    const [inputBookType, setInputBookType] = useState(() =>
        readDraftString(SETUP_DRAFT_STORAGE_KEYS.bookType, DEFAULT_SETUP_BOOK_TYPE)
    );
    const [inputCustomWords, setInputCustomWords] = useState(readDraftCustomWords);
    const [inputSeriesOpener, setInputSeriesOpener] = useState(
        () => readDraftString(SETUP_DRAFT_STORAGE_KEYS.seriesOpener) === '1'
    );
    const [inputSeriesTitle, setInputSeriesTitle] = useState(() =>
        readDraftString(SETUP_DRAFT_STORAGE_KEYS.seriesTitle)
    );

    const [inputSerial, setInputSerial] = useState(() => readDraftString(SETUP_DRAFT_STORAGE_KEYS.serial) === '1');
    const [inputSerialRotation, setInputSerialRotation] = useState<SetupSerialRotation>(() =>
        readDraftString(SETUP_DRAFT_STORAGE_KEYS.serialRotation) === 'ensemble' ? 'ensemble' : 'anchored'
    );

    const [inputContentPreset, setContentPreset] = useState<SetupContentPreset>(() =>
        asContentPreset(readDraftString(SETUP_DRAFT_STORAGE_KEYS.contentPreset))
    );
    const setInputContentPreset = useCallback((preset: string) => setContentPreset(asContentPreset(preset)), []);
    useEffect(() => {
        persistDraftText(SETUP_DRAFT_STORAGE_KEYS.contentPreset, inputContentPreset);
    }, [inputContentPreset]);

    const [inputStoryForm, setInputStoryForm] = useState(() =>
        readDraftString(SETUP_DRAFT_STORAGE_KEYS.storyForm, DEFAULT_SETUP_STORY_FORM)
    );
    useEffect(() => {
        persistDraftText(
            SETUP_DRAFT_STORAGE_KEYS.storyForm,
            inputStoryForm && inputStoryForm !== DEFAULT_SETUP_STORY_FORM ? inputStoryForm : ''
        );
    }, [inputStoryForm]);

    const [inputStyleSeed, setInputStyleSeed] = useState<PremiseStyleSeed | null>(() => {
        try {
            const parsed = JSON.parse(readDraftString(SETUP_DRAFT_STORAGE_KEYS.styleSeed, 'null')) as unknown;
            return parsed && typeof parsed === 'object' ? (parsed as PremiseStyleSeed) : null;
        } catch {
            return null;
        }
    });
    useEffect(() => {
        persistDraftText(
            SETUP_DRAFT_STORAGE_KEYS.styleSeed,
            inputStyleSeed ? JSON.stringify(inputStyleSeed) : ''
        );
    }, [inputStyleSeed]);

    useEffect(() => {
        persistDraftText(SETUP_DRAFT_STORAGE_KEYS.title, inputTitle);
    }, [inputTitle]);
    useEffect(() => {
        persistDraftText(SETUP_DRAFT_STORAGE_KEYS.concept, inputConcept);
    }, [inputConcept]);
    useEffect(() => {
        persistDraftText(SETUP_DRAFT_STORAGE_KEYS.authorNote, inputAuthorNote);
    }, [inputAuthorNote]);
    useEffect(() => {
        safeLocalStorageSet(SETUP_DRAFT_STORAGE_KEYS.writingMode, inputWritingMode || 'novel');
    }, [inputWritingMode]);
    useEffect(() => {
        safeLocalStorageSet(SETUP_DRAFT_STORAGE_KEYS.bookType, inputBookType || DEFAULT_SETUP_BOOK_TYPE);
    }, [inputBookType]);
    useEffect(() => {
        safeLocalStorageSet(SETUP_DRAFT_STORAGE_KEYS.customWords, inputCustomWords);
    }, [inputCustomWords]);
    useEffect(() => {
        persistDraftText(SETUP_DRAFT_STORAGE_KEYS.seriesOpener, inputSeriesOpener ? '1' : '');
    }, [inputSeriesOpener]);
    useEffect(() => {
        persistDraftText(SETUP_DRAFT_STORAGE_KEYS.seriesTitle, inputSeriesTitle);
    }, [inputSeriesTitle]);
    useEffect(() => {
        persistDraftText(SETUP_DRAFT_STORAGE_KEYS.serial, inputSerial ? '1' : '');
    }, [inputSerial]);
    useEffect(() => {
        persistDraftText(SETUP_DRAFT_STORAGE_KEYS.serialRotation, inputSerialRotation === 'ensemble' ? 'ensemble' : '');
    }, [inputSerialRotation]);

    const resetSetupDraftFields = useCallback(() => {
        setInputTitle('');
        setInputConcept('');
        setInputAuthorNote('');
        setInputWritingMode('novel');
        setInputBookType(DEFAULT_SETUP_BOOK_TYPE);
        setInputCustomWords(DEFAULT_SETUP_CUSTOM_WORDS);
        setInputSeriesOpener(false);
        setInputSeriesTitle('');
        setInputSerial(false);
        setInputSerialRotation('anchored');
        setContentPreset('');
        setInputStoryForm(DEFAULT_SETUP_STORY_FORM);
        setInputStyleSeed(null);
        try {
            for (const key of Object.values(SETUP_DRAFT_STORAGE_KEYS)) localStorage.removeItem(key);
        } catch {
            // Storage unavailable; nothing to remove.
        }
    }, []);

    return {
        inputTitle,
        setInputTitle,
        inputConcept,
        setInputConcept,
        inputAuthorNote,
        setInputAuthorNote,
        inputWritingMode,
        setInputWritingMode,
        inputBookType,
        setInputBookType,
        inputCustomWords,
        setInputCustomWords,
        inputSeriesOpener,
        setInputSeriesOpener,
        inputSeriesTitle,
        setInputSeriesTitle,
        inputSerial,
        setInputSerial,
        inputSerialRotation,
        setInputSerialRotation,
        inputContentPreset,
        setInputContentPreset,
        inputStoryForm,
        setInputStoryForm,
        inputStyleSeed,
        setInputStyleSeed,
        resetSetupDraftFields
    };
}
