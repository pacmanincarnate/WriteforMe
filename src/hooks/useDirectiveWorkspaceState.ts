/**
 * @module hooks/useDirectiveWorkspaceState
 * State of the Request Change page: the request being typed, the current plan and the ones
 * before it, and whether written text follows a change to its outline (persisted). The planner and executor live in `@/pipeline`, the plan edit handlers in
 * `useDirectivePlanEditors`.
 */

import { useCallback, useEffect, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { STORAGE_KEYS } from '@/config';
import { clearDirectivePlanResults, type DirectivePlan } from '@/domain/story';
import { usePersistedBoolean } from './usePersistedBoolean';

export const DIRECTIVE_CASCADE_STORAGE_KEY = STORAGE_KEYS.directiveCascade;

type Setter<T> = Dispatch<SetStateAction<T>>;

export interface UseDirectiveWorkspaceStateResult {
    directiveInput: string;
    setDirectiveInput: Setter<string>;
    directivePlan: DirectivePlan | null;
    setDirectivePlan: Setter<DirectivePlan | null>;
    isPlanningDirective: boolean;
    setIsPlanningDirective: Setter<boolean>;
    /** Story snapshot taken before a plan is executed, for Undo. */
    directiveUndoSnapshot: unknown;
    setDirectiveUndoSnapshot: Setter<unknown>;
    isExecutingDirective: boolean;
    setIsExecutingDirective: Setter<boolean>;
    protectWrittenProse: boolean;
    setProtectWrittenProse: Setter<boolean>;
    /** Persisted; on unless the user turned it off. */
    cascadeSceneChanges: boolean;
    setCascadeSceneChanges: Setter<boolean>;
    directiveRefinement: string;
    setDirectiveRefinement: Setter<string>;
    directivePlanHistory: DirectivePlan[];
    setDirectivePlanHistory: Setter<DirectivePlan[]>;
    expandedDirectiveActions: Record<string, boolean>;
    setExpandedDirectiveActions: Setter<Record<string, boolean>>;
    /** Back to the plan before this one, or to the one just discarded. */
    restorePreviousDirectivePlan: () => void;
    /** Takes the plan off the page. It is kept as the previous plan. */
    discardDirectivePlan: () => void;
    /** Empties the page for the next request. What was applied stays in the story. */
    startNewDirectiveRequest: () => void;
}

/** `storyId` is the open story: a plan and its way back belong to one story and go with it. */
export function useDirectiveWorkspaceState(storyId = ''): UseDirectiveWorkspaceStateResult {
    const [directiveInput, setDirectiveInput] = useState('');
    const [directivePlan, setDirectivePlan] = useState<DirectivePlan | null>(null);
    const [isPlanningDirective, setIsPlanningDirective] = useState(false);
    const [directiveUndoSnapshot, setDirectiveUndoSnapshot] = useState<unknown>(null);
    const [isExecutingDirective, setIsExecutingDirective] = useState(false);
    // The plan shows everything it changes before it is applied, so nothing asked for is held back.
    const [protectWrittenProse, setProtectWrittenProse] = useState(false);
    const [cascadeSceneChanges, setCascadeSceneChanges] = usePersistedBoolean(
        DIRECTIVE_CASCADE_STORAGE_KEY,
        true,
        'directive cascade'
    );
    const [directiveRefinement, setDirectiveRefinement] = useState('');
    const [directivePlanHistory, setDirectivePlanHistory] = useState<DirectivePlan[]>([]);
    const [expandedDirectiveActions, setExpandedDirectiveActions] = useState<Record<string, boolean>>({});

    /** Puts another plan, or none, on the page. Nothing of it is applied yet. */
    const showPlan = useCallback((plan: DirectivePlan | null, history: DirectivePlan[]): void => {
        setDirectivePlan(plan ? clearDirectivePlanResults(plan) : null);
        setDirectivePlanHistory(history);
        setDirectiveUndoSnapshot(null);
        setDirectiveRefinement('');
        setExpandedDirectiveActions({});
    }, []);

    useEffect(() => showPlan(null, []), [storyId, showPlan]);

    const isBusy = isPlanningDirective || isExecutingDirective;
    const restorePreviousDirectivePlan = (): void => {
        if (isBusy || !directivePlanHistory.length) return;
        showPlan(directivePlanHistory[directivePlanHistory.length - 1], directivePlanHistory.slice(0, -1));
    };
    const discardDirectivePlan = (): void => {
        if (isBusy || !directivePlan) return;
        showPlan(null, [...directivePlanHistory, directivePlan]);
    };
    const startNewDirectiveRequest = (): void => {
        if (isBusy) return;
        showPlan(null, []);
        setDirectiveInput('');
    };

    return {
        directiveInput,
        setDirectiveInput,
        directivePlan,
        setDirectivePlan,
        isPlanningDirective,
        setIsPlanningDirective,
        directiveUndoSnapshot,
        setDirectiveUndoSnapshot,
        isExecutingDirective,
        setIsExecutingDirective,
        protectWrittenProse,
        setProtectWrittenProse,
        cascadeSceneChanges,
        setCascadeSceneChanges,
        directiveRefinement,
        setDirectiveRefinement,
        directivePlanHistory,
        setDirectivePlanHistory,
        expandedDirectiveActions,
        setExpandedDirectiveActions,
        restorePreviousDirectivePlan,
        discardDirectivePlan,
        startNewDirectiveRequest
    };
}
