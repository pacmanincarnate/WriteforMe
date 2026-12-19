/**
 * @module hooks/readerChapterModel
 * Derived Reader chapter model: story -> chapters/flat scenes memoization,
 * current chapter/scene resolution, and the visible-scroll-chapter state.
 */

import { useMemo, useState } from 'react';
import type { MutableRefObject } from 'react';
import { countWords, readingMinutes } from '@/utils';
import type { FlatReaderSceneItem, ReaderChapterItem, ReaderSceneItem } from './readerControllerTypes';

export interface UseReaderChapterModelParams {
    story: Record<string, unknown> | null | undefined;
    selectedSequence: number | null;
    selectedScene: number | null;
    flatStoryScenesRef: MutableRefObject<FlatReaderSceneItem[]>;
}

/** Builds the chapter/flat-scene model and resolves the current chapter/scene. */
export function useReaderChapterModel({
    story,
    selectedSequence,
    selectedScene,
    flatStoryScenesRef
}: UseReaderChapterModelParams) {
    const storySequences = story?.sequences;
    const storyScenes = story?.scenes;
    const storyProse = story?.prose;

    const storyChapters = useMemo<ReaderChapterItem[]>(() => {
        const list: ReaderChapterItem[] = [];
        if (!Array.isArray(storySequences)) return list;
        const scenesMap = (storyScenes || {}) as Record<string, Array<Record<string, unknown>>>;
        const proseMap = (storyProse || {}) as Record<
            string,
            { final?: string; draft?: string } | undefined
        >;

        (storySequences as Array<Record<string, unknown>>).forEach((seq, seqIdx) => {
            const seqScenes = scenesMap[`${seqIdx}`] || [];
            const scenesWithData: ReaderSceneItem[] = seqScenes.map((scene, sceneIdx) => {
                const sId = `${seqIdx}-${sceneIdx}`;
                const proseObj = proseMap[sId];
                const proseText =
                    proseObj && (proseObj.final || proseObj.draft)
                        ? String(proseObj.final || proseObj.draft)
                        : '';
                const words = countWords(proseText);
                const readTime = readingMinutes(words);
                return {
                    seqIdx,
                    sceneIdx,
                    scene,
                    sceneKey: sId,
                    hasProse: Boolean(proseText),
                    proseText,
                    wordCount: words,
                    readingTime: readTime
                };
            });

            const totalWords = scenesWithData.reduce((sum, sc) => sum + sc.wordCount, 0);
            const totalReadingTime = scenesWithData.reduce((sum, sc) => sum + sc.readingTime, 0);
            const hasAnyProse = scenesWithData.some((sc) => sc.hasProse);

            list.push({
                chapterIndex: seqIdx,
                seqIdx,
                chapterNumber: (seq.number as string | number) || seqIdx + 1,
                title: String(seq.title || `Chapter ${String(seq.number || seqIdx + 1)}`),
                summary: String(seq.summary || ''),
                sequence: seq,
                scenes: scenesWithData,
                totalWords,
                totalReadingTime,
                hasAnyProse
            });
        });
        return list;
    }, [storySequences, storyScenes, storyProse]);

    const currentChapterIndex = useMemo(() => {
        if (selectedSequence === null || selectedSequence === undefined) return 0;
        return selectedSequence >= 0 && selectedSequence < storyChapters.length
            ? selectedSequence
            : 0;
    }, [selectedSequence, storyChapters]);

    const currentChapter = storyChapters[currentChapterIndex] || storyChapters[0] || null;
    const [visibleScrollChapter, setVisibleScrollChapter] = useState(0);

    const flatStoryScenes = useMemo<FlatReaderSceneItem[]>(() => {
        const list: FlatReaderSceneItem[] = [];
        if (!Array.isArray(storySequences)) return list;
        const scenesMap = (storyScenes || {}) as Record<string, Array<Record<string, unknown>>>;
        const proseMap = (storyProse || {}) as Record<
            string,
            { final?: string; draft?: string } | undefined
        >;

        (storySequences as Array<Record<string, unknown>>).forEach((seq, seqIdx) => {
            const seqScenes = scenesMap[`${seqIdx}`] || [];
            seqScenes.forEach((scene, sceneIdx) => {
                const sId = `${seqIdx}-${sceneIdx}`;
                const proseObj = proseMap[sId];
                const proseText =
                    proseObj && (proseObj.final || proseObj.draft)
                        ? String(proseObj.final || proseObj.draft)
                        : '';
                const words = countWords(proseText);
                const readTime = readingMinutes(words);

                list.push({
                    seqIdx,
                    sceneIdx,
                    scene,
                    sequence: seq,
                    sceneKey: sId,
                    hasProse: Boolean(proseText),
                    proseText,
                    wordCount: words,
                    readingTime: readTime
                });
            });
        });
        return list;
    }, [storySequences, storyScenes, storyProse]);
    flatStoryScenesRef.current = flatStoryScenes;

    const currentFlatSceneIndex = useMemo(() => {
        if (selectedSequence === null || selectedScene === null) return 0;
        const idx = flatStoryScenes.findIndex(
            (s) => s.seqIdx === selectedSequence && s.sceneIdx === selectedScene
        );
        return idx >= 0 ? idx : 0;
    }, [flatStoryScenes, selectedSequence, selectedScene]);

    const currentReaderSceneItem = flatStoryScenes[currentFlatSceneIndex] || null;

    return {
        storyChapters,
        currentChapterIndex,
        currentChapter,
        visibleScrollChapter,
        setVisibleScrollChapter,
        flatStoryScenes,
        currentFlatSceneIndex,
        currentReaderSceneItem
    };
}
