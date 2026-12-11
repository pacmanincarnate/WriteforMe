/**
 * @module views/reader/useReaderTtsHighlight
 * Karaoke TTS sync: cue-cursor tracking and the scene-scoped CSS Custom Highlight effect (Effect A).
 */

import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { useEffect, useMemo, useRef } from 'react';
import { layoutWidthPx } from '@/config';
import { asWritten } from '@/domain/audio';
import type { SpokenLocationState } from '@/hooks/useReaderAudioFollow';
import type { ReaderViewProps } from './readerTypes';

interface HighlightRegistryLike {
    set: (name: string, highlight: unknown) => void;
    delete: (name: string) => void;
}

interface CueCursorState {
    sceneKey: string | null;
    chunkIdx: number;
    subTurnIdx: number;
    startOffset: number;
    nextSearchOffset: number;
}

function getCssHighlights(): HighlightRegistryLike | null {
    if (typeof CSS === 'undefined') return null;
    const cssObj = CSS as unknown as { highlights?: HighlightRegistryLike };
    return cssObj.highlights || null;
}

function getHighlightCtor(): (new (range: Range) => unknown) | null {
    const g = globalThis as unknown as { Highlight?: new (range: Range) => unknown };
    return typeof g.Highlight === 'function' ? g.Highlight : null;
}

type UseReaderTtsHighlightOptions = Pick<
    ReaderViewProps,
    | 'story'
    | 'selectedScene'
    | 'readerSettings'
    | 'readerTotalPages'
    | 'readerContainerWidth'
    | 'readerColumnsContainerRef'
    | 'readerScrollContainerRef'
    | 'ttsStatus'
    | 'ttsQueue'
    | 'ttsCurrentChunkIndex'
    | 'ttsPlayingScene'
    | 'ttsIsMiniPlayerVisible'
    | 'ttsCurrentTime'
    | 'ttsDuration'
> & {
    activeChapterIdx: number;
    activeSpokenLocationRef: MutableRefObject<SpokenLocationState | null>;
    setSpokenFollowTick: Dispatch<SetStateAction<number>>;
    audioClearancePx: number | null;
};

export function useReaderTtsHighlight({
    story,
    selectedScene,
    readerSettings,
    readerTotalPages,
    readerContainerWidth,
    readerColumnsContainerRef,
    readerScrollContainerRef,
    ttsStatus,
    ttsQueue,
    ttsCurrentChunkIndex,
    ttsPlayingScene,
    ttsIsMiniPlayerVisible,
    ttsCurrentTime,
    ttsDuration,
    activeChapterIdx,
    activeSpokenLocationRef,
    setSpokenFollowTick,
    audioClearancePx,
}: UseReaderTtsHighlightOptions) {
    const lastCueCursorRef = useRef<CueCursorState>({
        sceneKey: null,
        chunkIdx: -1,
        subTurnIdx: -1,
        startOffset: 0,
        nextSearchOffset: 0
    });

    const currentQueueChunk = (ttsQueue && ttsQueue[ttsCurrentChunkIndex]) || null;
    const activeSubTurnIdx = useMemo(() => {
        if (
            !Array.isArray(currentQueueChunk?.turns) ||
            currentQueueChunk.turns.length <= 1 ||
            !(ttsDuration > 0)
        ) {
            return -1;
        }
        const weights = currentQueueChunk.turns.map((t) =>
            Math.max(12, String(t.text || '').length)
        );
        const totalW = weights.reduce((a, b) => a + b, 0);
        const progressW = Math.min(1, Math.max(0, (ttsCurrentTime || 0) / ttsDuration)) * totalW;
        let accW = 0;
        for (let ti = 0; ti < currentQueueChunk.turns.length; ti++) {
            accW += weights[ti];
            if (progressW <= accW || ti === currentQueueChunk.turns.length - 1) {
                return ti;
            }
        }
        return 0;
    }, [currentQueueChunk, ttsCurrentTime, ttsDuration]);

    // Effect A: Scene-Scoped Minimal Highlight + Exact Multi-Column Page Calculation (NO page turning)
    useEffect(() => {
        const isKaraokeActive =
            (ttsStatus === 'playing' || ttsStatus === 'paused') &&
            Boolean(ttsQueue) &&
            ttsQueue.length > 0;

        const columnsEl = readerColumnsContainerRef?.current;
        const scrollEl = readerScrollContainerRef?.current;
        const containers = [columnsEl, scrollEl].filter((el): el is HTMLDivElement => Boolean(el));

        containers.forEach((c) => {
            if (isKaraokeActive) {
                c.classList.add('reader-karaoke-active');
            } else {
                c.classList.remove('reader-karaoke-active');
            }
        });

        document
            .querySelectorAll('.reader-karaoke-highlight, .reader-active-cue-block')
            .forEach((el) => {
                el.classList.remove('reader-karaoke-highlight', 'reader-active-cue-block');
            });

        const cssHighlights = getCssHighlights();
        if (cssHighlights) {
            cssHighlights.delete('reader-karaoke');
        }

        if (!isKaraokeActive) {
            activeSpokenLocationRef.current = null;
            lastCueCursorRef.current = {
                sceneKey: null,
                chunkIdx: -1,
                subTurnIdx: -1,
                startOffset: 0,
                nextSearchOffset: 0
            };
            return;
        }

        const currentChunk = ttsQueue[ttsCurrentChunkIndex];
        if (!currentChunk || !currentChunk.text) return;

        const cueSeq =
            typeof currentChunk.seqIdx === 'number'
                ? currentChunk.seqIdx
                : (ttsPlayingScene?.seqIdx ?? activeChapterIdx);
        const cueScene =
            typeof currentChunk.sceneIdx === 'number'
                ? currentChunk.sceneIdx
                : (ttsPlayingScene?.sceneIdx ?? (selectedScene || 0));
        const cueSceneKey = `${cueSeq}-${cueScene}`;

        let targetCueText = currentChunk.text;
        if (
            activeSubTurnIdx >= 0 &&
            Array.isArray(currentChunk.turns) &&
            currentChunk.turns[activeSubTurnIdx]?.text
        ) {
            targetCueText = String(currentChunk.turns[activeSubTurnIdx].text);
        }

        if (readerSettings.readingMode === 'paginated' && cueSeq !== activeChapterIdx) {
            activeSpokenLocationRef.current = {
                seqIdx: cueSeq,
                sceneIdx: cueScene,
                chunkIdx: ttsCurrentChunkIndex,
                pageIndex: 0,
                inDom: false
            };
            return;
        }

        const sceneContainerId =
            readerSettings.readingMode === 'paginated'
                ? `reader-paginated-scene-${cueSeq}-${cueScene}`
                : `reader-scene-${cueSeq}-${cueScene}`;
        const sceneRoot =
            document.getElementById(sceneContainerId) ||
            (readerSettings.readingMode === 'paginated' ? columnsEl : scrollEl);
        if (!sceneRoot) {
            activeSpokenLocationRef.current = {
                seqIdx: cueSeq,
                sceneIdx: cueScene,
                chunkIdx: ttsCurrentChunkIndex,
                pageIndex: 0,
                inDom: false
            };
            return;
        }

        const readerTextEls = sceneRoot.classList?.contains('reader-text')
            ? [sceneRoot]
            : Array.from(sceneRoot.querySelectorAll('.reader-text'));
        if (!readerTextEls || readerTextEls.length === 0) return;

        const textNodes: Text[] = [];
        readerTextEls.forEach((rEl) => {
            const walker = document.createTreeWalker(rEl, NodeFilter.SHOW_TEXT, null);
            let node: Node | null;
            while ((node = walker.nextNode())) {
                textNodes.push(node as Text);
            }
        });
        if (textNodes.length === 0) return;

        let fullText = '';
        const charMap: Array<{ nodeIdx: number; offset: number }> = [];
        textNodes.forEach((tNode, nodeIdx) => {
            const str = tNode.textContent || '';
            for (let i = 0; i < str.length; i++) {
                charMap.push({ nodeIdx, offset: i });
                fullText += str[i];
            }
        });
        if (!fullText) return;

        // The voices were given the spoken forms; the page shows the terms as written.
        const rawWords = asWritten(String(targetCueText), story?.pronunciations)
            .trim()
            .split(/\s+/)
            .map((w) => w.replace(/[^\w]/g, ''))
            .filter(Boolean);
        if (rawWords.length === 0) return;

        const escapeRegex = (s: string) => s.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
        const buildRegex = (words: string[]) => {
            if (!words.length) return null;
            return new RegExp(words.map((w) => escapeRegex(w)).join('[^\\w]+'), 'i');
        };

        const findMatch = (searchFrom: number) => {
            const hay = searchFrom > 0 ? fullText.slice(searchFrom) : fullText;
            const candidates = [rawWords];
            if (rawWords.length > 6) candidates.push(rawWords.slice(0, 6));
            if (rawWords.length > 3) candidates.push(rawWords.slice(0, 4));
            for (const words of candidates) {
                try {
                    const re = buildRegex(words);
                    const m = re ? re.exec(hay) : null;
                    if (m) return { index: searchFrom + m.index, length: m[0].length };
                } catch {
                    // Ignore malformed candidate pattern
                }
            }
            return null;
        };

        const prevCursor = lastCueCursorRef.current;
        const sameScene = prevCursor.sceneKey === cueSceneKey;
        const isSamePosition =
            sameScene &&
            ttsCurrentChunkIndex === prevCursor.chunkIdx &&
            activeSubTurnIdx === (prevCursor.subTurnIdx ?? -1);
        const isAdvancing =
            sameScene &&
            (ttsCurrentChunkIndex > prevCursor.chunkIdx ||
                (ttsCurrentChunkIndex === prevCursor.chunkIdx &&
                    activeSubTurnIdx > (prevCursor.subTurnIdx ?? -1)));
        const searchOffset = isSamePosition
            ? Math.max(0, prevCursor.startOffset - 4)
            : isAdvancing
              ? Math.max(0, prevCursor.nextSearchOffset - 8)
              : 0;
        let match = findMatch(searchOffset);
        if (!match && searchOffset > 0) {
            match = findMatch(0);
        }

        if (match && match.index < charMap.length) {
            lastCueCursorRef.current = {
                sceneKey: cueSceneKey,
                chunkIdx: ttsCurrentChunkIndex,
                subTurnIdx: activeSubTurnIdx,
                startOffset: match.index,
                nextSearchOffset: match.index + Math.max(1, match.length)
            };

            const startMapping = charMap[match.index];
            const endIdx = Math.min(charMap.length - 1, match.index + match.length - 1);
            const endMapping = charMap[endIdx];

            if (startMapping && endMapping) {
                const startNode = textNodes[startMapping.nodeIdx];
                const endNode = textNodes[endMapping.nodeIdx];
                if (startNode && endNode) {
                    try {
                        const range = document.createRange();
                        range.setStart(startNode, startMapping.offset);
                        range.setEnd(endNode, endMapping.offset + 1);

                        const HighlightCtor = getHighlightCtor();
                        if (cssHighlights && HighlightCtor) {
                            cssHighlights.set('reader-karaoke', new HighlightCtor(range));
                        } else {
                            for (let ni = startMapping.nodeIdx; ni <= endMapping.nodeIdx; ni++) {
                                const p = textNodes[ni]?.parentElement;
                                if (p && !p.classList.contains('reader-text')) {
                                    p.classList.add('reader-karaoke-highlight');
                                }
                            }
                        }

                        const cueBlock =
                            startNode.parentElement?.closest('p, blockquote, h1, h2, h3, h4, li') ||
                            startNode.parentElement;
                        if (cueBlock && !cueBlock.classList.contains('reader-text')) {
                            cueBlock.classList.add('reader-active-cue-block');
                        }

                        let targetPage = 0;
                        if (
                            readerSettings.readingMode === 'paginated' &&
                            readerContainerWidth > 0 &&
                            columnsEl
                        ) {
                            const colGap =
                                layoutWidthPx() <= 640 ? 24 : 48;
                            const stride = readerContainerWidth + colGap;
                            const containerRect = columnsEl.getBoundingClientRect();
                            const rects =
                                typeof range.getClientRects === 'function'
                                    ? range.getClientRects()
                                    : null;
                            const firstRect =
                                rects && rects.length > 0 ? rects[0] : range.getBoundingClientRect();
                            if (firstRect && (firstRect.width > 0 || firstRect.height > 0)) {
                                const relLeft = firstRect.left - containerRect.left;
                                targetPage = Math.max(0, Math.floor((relLeft + 4) / stride));
                            } else {
                                const colLeft = startNode.parentElement
                                    ? startNode.parentElement.offsetLeft || 0
                                    : 0;
                                targetPage = Math.max(0, Math.floor((colLeft + 4) / stride));
                            }
                            if (readerTotalPages > 0) {
                                targetPage = Math.min(readerTotalPages - 1, targetPage);
                            }
                        }

                        activeSpokenLocationRef.current = {
                            seqIdx: cueSeq,
                            sceneIdx: cueScene,
                            chunkIdx: ttsCurrentChunkIndex,
                            pageIndex: targetPage,
                            inDom: true,
                            rangeStartEl: cueBlock || startNode.parentElement,
                            range
                        };
                        setSpokenFollowTick((t) => (t + 1) % 1000000);
                    } catch (err) {
                        console.warn('Karaoke range error:', err);
                    }
                }
            }
        }
    }, [
        ttsStatus,
        ttsCurrentChunkIndex,
        ttsQueue,
        activeSubTurnIdx,
        ttsPlayingScene,
        activeChapterIdx,
        selectedScene,
        readerSettings.readingMode,
        readerContainerWidth,
        readerTotalPages,
        ttsIsMiniPlayerVisible,
        audioClearancePx,
        readerColumnsContainerRef,
        readerScrollContainerRef,
        story?.pronunciations
    ]);
}
