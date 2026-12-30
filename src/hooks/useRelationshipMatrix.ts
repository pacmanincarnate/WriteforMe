/**
 * @module hooks/useRelationshipMatrix
 * Relationships view state: the pair being read, and whether the grid can still scroll left or
 * right (drives the edge fades). What the pair feels is read from the story, never copied here.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { RelationshipPair } from '@/domain/story/relationshipEdits';

export interface MatrixScrollState {
    left: boolean;
    right: boolean;
}

export interface UseRelationshipMatrixParams {
    view: string;
    matrixView: string;
    storyId: string | undefined;
    castCount: number | undefined;
}

export interface UseRelationshipMatrixResult {
    selectedPair: RelationshipPair | null;
    setSelectedPair: (pair: RelationshipPair | null) => void;
    matrixScroll: MatrixScrollState;
    matrixScrollRef: RefObject<HTMLDivElement>;
    measureMatrixScroll: () => void;
}

/** Which edges of a horizontally scrolling element still have content beyond them. */
export function readScrollEdges(
    el: Pick<HTMLElement, 'scrollWidth' | 'clientWidth' | 'scrollLeft'> | null
): MatrixScrollState {
    const overflow = !!el && el.scrollWidth > el.clientWidth + 1;
    return {
        left: overflow && !!el && el.scrollLeft > 1,
        right: overflow && !!el && el.scrollLeft + el.clientWidth < el.scrollWidth - 1
    };
}

export function useRelationshipMatrix({
    view,
    matrixView,
    storyId,
    castCount
}: UseRelationshipMatrixParams): UseRelationshipMatrixResult {
    const [selectedPair, setSelectedPair] = useState<RelationshipPair | null>(null);
    const [matrixScroll, setMatrixScroll] = useState<MatrixScrollState>({ left: false, right: false });
    const matrixScrollRef = useRef<HTMLDivElement>(null);

    const measureMatrixScroll = useCallback(() => {
        const { left, right } = readScrollEdges(matrixScrollRef.current);
        setMatrixScroll((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
    }, []);

    useEffect(() => {
        const el = matrixScrollRef.current;
        measureMatrixScroll();
        if (!el || view !== 'relationships' || matrixView !== 'grid') return;
        const observer =
            typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measureMatrixScroll);
        observer?.observe(el);
        if (el.firstElementChild) observer?.observe(el.firstElementChild);
        window.addEventListener('resize', measureMatrixScroll);
        return () => {
            observer?.disconnect();
            window.removeEventListener('resize', measureMatrixScroll);
        };
    }, [view, matrixView, storyId, castCount, measureMatrixScroll]);

    return { selectedPair, setSelectedPair, matrixScroll, matrixScrollRef, measureMatrixScroll };
}
