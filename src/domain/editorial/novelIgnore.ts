/**
 * @module domain/editorial/novelIgnore
 * What the author never wants polished: a phrase, a scene, or a kind of problem. The rules are
 * stored on the story's editorial harness and compiled into its Aesthetic Constitution. Adding or
 * removing a rule recompiles the constitution. They hold twice: when a pass picks its problems, and
 * when an edit is made, because a rule can be added in between.
 */

import { normalizeIntentionalOverrides } from '@/domain/story';
import { compileAestheticConstitution } from './aestheticConstitution';
import type { EditorialStoryInput } from './xmlNormalization';

export interface NovelIgnoreRuleDraft {
    rule_type?: string;
    scope?: string;
    pattern: string;
    reason?: string;
}

/** What `isExemptFromEdits` needs to know about a problem. */
export interface EditCandidate {
    category: string;
    sceneId: string;
    displayCoord?: string;
    startAnchor?: string;
}

type HarnessStory = EditorialStoryInput & {
    editorial_harness?: Record<string, unknown> | null;
};

/** The story's current rules, from whichever of the three historical locations holds them. */
export function getNovelIgnoreRules(story: HarnessStory): Array<Record<string, unknown>> {
    const harness = (story.editorial_harness || {}) as {
        constitution?: { intentionalOverrides?: unknown };
        customConstitutionOverrides?: unknown;
        novelignore?: unknown;
    };
    return normalizeIntentionalOverrides(
        harness.constitution?.intentionalOverrides || harness.customConstitutionOverrides || harness.novelignore
    );
}

/** Whether the author asked for this wording to be left as it is. */
export function isAllowedPhrase(phrase: unknown, rules: Array<Record<string, unknown>>): boolean {
    const wording = String(phrase || '').toLowerCase();
    return rules.some((rule) => {
        const allowed = String(rule.pattern || rule.phrase || '').trim().toLowerCase();
        return rule.rule_type === 'ALLOW_PHRASE' && allowed !== '' && wording.includes(allowed);
    });
}

/** Whether a rule covers the whole problem: its scene, its kind, or (in older rules) its category. */
export function isExemptFromEdits(candidate: EditCandidate, rules: Array<Record<string, unknown>>): boolean {
    return rules.some((rule) => {
        const type = String(rule.rule_type || '');
        const pattern = String(rule.pattern || '').trim();
        if (type === 'ALLOW_PHRASE') return false;
        if (type === 'EXEMPT_SCENE') return pattern !== '' && [candidate.sceneId, candidate.displayCoord].includes(pattern);
        if (type === 'IGNORE_DEFECT_CLASS') return pattern !== '' && pattern === candidate.category;
        const inScope = [undefined, 'GLOBAL', candidate.sceneId, candidate.startAnchor].includes(
            rule.scope as string | undefined
        );
        return inScope && type !== '' && (type === 'ALL' || candidate.category.includes(type));
    });
}

/** Whether the rules cover every problem that a planned edit is for. */
export function isEditRuledOut(tickets: EditCandidate[] | undefined, rules: Array<Record<string, unknown>>): boolean {
    return Boolean(tickets?.length) && (tickets || []).every((ticket) => isExemptFromEdits(ticket, rules));
}

/** The first allowed phrase that `before` has more often than `after`, or '' when all are kept. */
export function droppedPhrase(before: string, after: string, rules: Array<Record<string, unknown>>): string {
    const count = (text: string, phrase: string): number => text.toLowerCase().split(phrase.toLowerCase()).length - 1;
    const phrases = rules
        .filter((rule) => rule.rule_type === 'ALLOW_PHRASE')
        .map((rule) => String(rule.pattern || rule.phrase || '').trim())
        .filter(Boolean);
    return phrases.find((phrase) => count(after, phrase) < count(before, phrase)) || '';
}

function withRules<T extends HarnessStory>(story: T, rules: Array<Record<string, unknown>>): T {
    return {
        ...story,
        editorial_harness: {
            ...(story.editorial_harness || {}),
            customConstitutionOverrides: rules,
            constitution: compileAestheticConstitution(story, rules)
        }
    };
}

/** Appends a rule (pattern trimmed, other fields defaulted). */
export function addNovelIgnoreRule<T extends HarnessStory>(story: T, draft: NovelIgnoreRuleDraft): T {
    return withRules(story, [
        ...getNovelIgnoreRules(story),
        {
            rule_type: draft.rule_type || 'ALLOW_PHRASE',
            scope: draft.scope || 'GLOBAL',
            pattern: draft.pattern.trim(),
            reason: draft.reason || 'Intentional stylistic exemption'
        }
    ]);
}

/** Removes the rule at `ruleIndex`. */
export function removeNovelIgnoreRule<T extends HarnessStory>(story: T, ruleIndex: number): T {
    return withRules(
        story,
        getNovelIgnoreRules(story).filter((_, i) => i !== ruleIndex)
    );
}
