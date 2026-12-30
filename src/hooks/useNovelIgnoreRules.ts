/**
 * @module hooks/useNovelIgnoreRules
 * Adds and removes the author's "Never change" rules on the Polish page. The edits are pure
 * functions in `@/domain/editorial/novelIgnore`; each change is also written straight to the
 * story database.
 */

import {
    addNovelIgnoreRule,
    removeNovelIgnoreRule,
    type EditorialStoryInput,
    type NovelIgnoreRuleDraft
} from '@/domain/editorial';

type HarnessStory = EditorialStoryInput & { editorial_harness?: Record<string, unknown> | null };

export interface UseNovelIgnoreRulesParams<TStory extends HarnessStory = HarnessStory> {
    setStory: (updater: (prev: TStory) => TStory) => unknown;
    /** Persists a story by id; failures are ignored (autosave will retry). */
    saveStory?: (id: string, story: TStory) => Promise<unknown>;
}

export interface UseNovelIgnoreRulesResult {
    handleAddNovelIgnoreRule: (rule: NovelIgnoreRuleDraft) => void;
    handleRemoveNovelIgnoreRule: (idx: number) => void;
}

export function useNovelIgnoreRules<TStory extends HarnessStory = HarnessStory>({
    setStory,
    saveStory
}: UseNovelIgnoreRulesParams<TStory>): UseNovelIgnoreRulesResult {
    const applyAndSave = (edit: (story: TStory) => TStory): void => {
        setStory((prev) => {
            const updated = edit(prev);
            if (saveStory && updated.id) {
                saveStory(updated.id, updated).catch(() => {});
            }
            return updated;
        });
    };

    return {
        handleAddNovelIgnoreRule: (rule) => {
            if (rule.pattern.trim()) applyAndSave((prev) => addNovelIgnoreRule(prev, rule));
        },
        handleRemoveNovelIgnoreRule: (idx) => applyAndSave((prev) => removeNovelIgnoreRule(prev, idx))
    };
}
