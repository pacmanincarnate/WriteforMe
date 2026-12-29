/**
 * @module pipeline/continuityBannedEntityRepair
 * Repairs flagged banned entity/place names using AI with a deterministic
 * grounded fallback, plus the shared audit seam used by the archivist.
 */

import {
    auditEntityNamesAndPlaces as domainAuditEntityNamesAndPlaces,
    FALLBACK_GROUNDED_NAMES,
    FALLBACK_GROUNDED_PLACES
} from '@/domain/slop';
import { createStoryNameRoll } from './nameBank';
import { nameAuditMode } from '@/domain/checks/checkMode';
import { PROMPTS } from '@/prompts';
import type { CastMember, EntityNameViolation } from '@/types';
import { decodeXmlEntities } from '@/utils';
import { asArray, asString, type PipelineRuntimeContext, type PipelineStory } from './context';

export interface RepairBannedEntitiesParams {
    violations?: EntityNameViolation[];
    existingNames?: string[];
    storyContext?: string;
    story?: PipelineStory | null;
    cast?: Array<CastMember & Record<string, unknown>>;
}

/** Infers grammatical pronouns (`he` | `she`) for a character from their profile and nearby context. */
export function inferCharacterPronouns(
    name: string,
    storyContext = '',
    castMember?: Record<string, unknown> | null
): 'he' | 'she' | undefined {
    const profileText = castMember
        ? [
              castMember.summary,
              castMember.core_flaw,
              castMember.core_desire,
              castMember.why_it_makes_sense,
              castMember.what_it_costs_them,
              castMember.way_of_living,
              castMember.shared_outlook,
              castMember.how_they_ended_up
          ]
              .map((v) => (typeof v === 'string' ? v : ''))
              .join(' ')
        : '';
    const firstWord = String(name || '').trim().split(/\s+/)[0] || '';
    const nearbyContext =
        firstWord && storyContext
            ? (storyContext.match(/[^.!?\n]+[.!?]?/g) || [])
                  .filter((s) => s.toLowerCase().includes(firstWord.toLowerCase()))
                  .join(' ')
            : '';
    const sample = `${profileText} ${nearbyContext}`.toLowerCase();
    if (!sample.trim()) return undefined;
    const heCount = (sample.match(/\b(?:he|him|his|himself)\b/g) || []).length;
    const sheCount = (sample.match(/\b(?:she|her|hers|herself)\b/g) || []).length;
    if (heCount > sheCount && heCount >= 1) return 'he';
    if (sheCount > heCount && sheCount >= 1) return 'she';
    return undefined;
}

export interface RepairBannedEntitiesResult {
    renameMap: Record<string, string>;
    usedFallback: boolean;
    remainingViolations: EntityNameViolation[];
}

export function getAuditFn(ctx: PipelineRuntimeContext) {
    return ctx.auditEntityNamesAndPlaces || domainAuditEntityNamesAndPlaces;
}

export function cascadeStringFields(
    obj: unknown,
    renameMap: Record<string, string>,
    replaceFn: (text: string, map: Record<string, string>) => string
): unknown {
    if (!obj || typeof obj !== 'object' || !renameMap || Object.keys(renameMap).length === 0) {
        return obj;
    }
    if (Array.isArray(obj)) {
        return obj.map((item) =>
            typeof item === 'string'
                ? replaceFn(item, renameMap)
                : cascadeStringFields(item, renameMap, replaceFn)
        );
    }
    const copy: Record<string, unknown> = {};
    const record = obj as Record<string, unknown>;
    Object.keys(record).forEach((k) => {
        const val = record[k];
        if (typeof val === 'string') copy[k] = replaceFn(val, renameMap);
        else if (val && typeof val === 'object') {
            copy[k] = cascadeStringFields(val, renameMap, replaceFn);
        } else {
            copy[k] = val;
        }
    });
    return copy;
}

/** Tells the author which names the story no longer has. */
export function reportRenames(ctx: PipelineRuntimeContext, renameMap: Record<string, string>): void {
    const pairs = Object.entries(renameMap).map(([from, to]) => `“${from}” is now “${to}”`);
    if (pairs.length === 0) return;
    const more = pairs.length > 3 ? `, and ${pairs.length - 3} more` : '';
    ctx.showToast(`Stock names replaced: ${pairs.slice(0, 3).join(', ')}${more}`, 'info');
}

/** Repairs flagged banned entity/place names using AI with deterministic grounded fallback. */
export async function repairBannedEntitiesWithAI(
    ctx: PipelineRuntimeContext,
    {
        violations = [],
        existingNames = [],
        storyContext = '',
        story: ctxStory = null,
        cast = []
    }: RepairBannedEntitiesParams = {}
): Promise<RepairBannedEntitiesResult> {
    if (!Array.isArray(violations) || violations.length === 0) {
        return { renameMap: {}, usedFallback: false, remainingViolations: [] };
    }
    // Set to Flag: name them in the log and rename nothing. Every caller treats an empty map as "no change".
    if (nameAuditMode(ctx.getSlopConfig()) === 'flag') {
        const names = [...new Set(violations.map((v) => String(v.name || '').trim()).filter(Boolean))];
        ctx.logPipelineValidation('Stock Names', false, violations.map((v) => `${v.name}: ${v.reason}`), null, {
            tierName: 'Stock Names',
            type: 'name_audit',
            actionTaken: 'Checks are set to flag, so they were kept as written.'
        });
        ctx.showToast(`Stock names kept as written: ${names.join(', ')}`, 'warning', { goTo: 'logs' });
        return { renameMap: {}, usedFallback: false, remainingViolations: violations.slice() };
    }
    const renameMap: Record<string, string> = {};
    const usedNamesLower = new Set(
        (existingNames || []).map((n) => String(n || '').trim().toLowerCase()).filter(Boolean)
    );
    let pending: EntityNameViolation[] = violations.slice();
    const auditFn = getAuditFn(ctx);
    const castPool = cast.length > 0 ? cast : asArray<CastMember & Record<string, unknown>>(ctxStory?.cast);
    const pronounsByName = new Map<string, 'he' | 'she'>();
    for (const v of violations) {
        if (v.entityType === 'place') continue;
        const member = castPool.find(
            (c) =>
                (v.id && c.id === v.id) ||
                asString(c.name).toLowerCase() === String(v.name || '').toLowerCase()
        );
        const inferred = inferCharacterPronouns(v.name, storyContext, member);
        if (inferred) pronounsByName.set(v.name, inferred);
    }

    // Real names for this story's time and place: offered to the model, and used if it fails twice.
    const nameRoll = violations.some((v) => v.entityType !== 'place')
        ? await createStoryNameRoll(ctx, {
              story: ctxStory,
              setting: `${asString(ctxStory?.concept)}\n${String(storyContext || '')}`,
              avoid: existingNames
          }).catch(() => null)
        : null;
    const nameBankHint = nameRoll
        ? `<name_bank>\nReal names people of this time and place carry (match the character's gender/pronouns):\n- Masculine: ${Array.from(
              { length: 5 },
              (_, i) => nameRoll.draw(`repair-m-${i}`, { pronouns: 'he' }).full
          ).join(', ')}\n- Feminine: ${Array.from(
              { length: 5 },
              (_, i) => nameRoll.draw(`repair-f-${i}`, { pronouns: 'she' }).full
          ).join(', ')}\n</name_bank>\n`
        : '';
    const slopConfig = ctx.getSlopConfig();

    const parseReplaceTags = (xmlText: string): Record<string, string> => {
        const pairs: Record<string, string> = {};
        if (!xmlText || typeof xmlText !== 'string') return pairs;
        const rx = /<replace\b([^>]*?)(?:\/>|>\s*<\/replace>)/gi;
        let m: RegExpExecArray | null;
        while ((m = rx.exec(xmlText)) !== null) {
            const attrs = m[1] || '';
            const oldM = attrs.match(/\bold\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
            const newM = attrs.match(/\bnew\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
            const oldVal = decodeXmlEntities((oldM && (oldM[1] || oldM[2])) || '').trim();
            const newVal = decodeXmlEntities((newM && (newM[1] || newM[2])) || '').trim();
            if (oldVal && newVal && oldVal.toLowerCase() !== newVal.toLowerCase()) {
                pairs[oldVal] = newVal;
            }
        }
        return pairs;
    };

    for (let attempt = 1; attempt <= 2 && pending.length > 0; attempt++) {
        try {
            const prompt = `<story_context>\n${String(storyContext || '').slice(0, 1400)}\n</story_context>\n<existing_cast_names>\n${Array.from(usedNamesLower).join(', ') || '(none)'}\n</existing_cast_names>\n<flagged_entities>\n${pending
                .map((v) => {
                    const p = pronounsByName.get(v.name);
                    const pTag = p ? ` | pronouns: ${p === 'he' ? 'he/him' : 'she/her'}` : '';
                    return `- [${v.entityType || 'character'} | ${v.severity || 'hard'}${pTag}] "${v.name}" -> ${v.reason}`;
                })
                .join('\n')}\n</flagged_entities>\n${nameBankHint}${attempt > 1 ? '<retry_note>Previous replacements were still flagged or collided with existing names. Provide fresh, culturally varied, everyday grounded names matching each character\'s pronouns.</retry_note>\n' : ''}Output ONLY <replacements><replace old="..." new="..." /></replacements>.`;
            const raw = await ctx.callAI(
                prompt,
                PROMPTS.entityNameRepair,
                false,
                `Entity Name Audit & Repair (Attempt ${attempt})`,
                'dev'
            );
            const parsed = parseReplaceTags(raw);
            const nextPending: EntityNameViolation[] = [];
            for (const v of pending) {
                const candidate = parsed[v.name];
                if (!candidate || usedNamesLower.has(candidate.toLowerCase())) {
                    nextPending.push(v);
                    continue;
                }
                const reAudit = auditFn({
                    characters:
                        v.entityType === 'character'
                            ? [{ name: candidate, id: v.id, role: v.role } as CastMember]
                            : [],
                    places: v.entityType === 'place' ? [candidate] : [],
                    existingCast: asArray<CastMember>(ctxStory?.cast),
                    slopConfig,
                    story: ctxStory
                });
                if (reAudit.valid) {
                    renameMap[v.name] = candidate;
                    usedNamesLower.add(candidate.toLowerCase());
                } else {
                    nextPending.push(v);
                }
            }
            pending = nextPending;
        } catch (err) {
            console.warn(`[repairBannedEntitiesWithAI] Attempt ${attempt} failed:`, err);
        }
    }

    let usedFallback = false;
    if (pending.length > 0) {
        const fallbackNames =
            Array.isArray(FALLBACK_GROUNDED_NAMES) && FALLBACK_GROUNDED_NAMES.length > 0
                ? FALLBACK_GROUNDED_NAMES
                : [
                      'Hannah Mercer',
                      'Thomas Callahan',
                      'Nadia Okafor',
                      'David Kowalski',
                      'Miriam Delgado',
                      'Samuel Lindqvist'
                  ];
        const fallbackPlaces =
            Array.isArray(FALLBACK_GROUNDED_PLACES) && FALLBACK_GROUNDED_PLACES.length > 0
                ? FALLBACK_GROUNDED_PLACES
                : ['Alder Street', 'St. Jude Annex', 'Harborview Foundry', 'Eastgate Station'];
        pending.forEach((v) => {
            const pool = v.entityType === 'place' ? fallbackPlaces : fallbackNames;
            let pick: string | undefined;
            if (nameRoll && v.entityType !== 'place') {
                // Drawn from the bank for the story's own time and place, matching shape and pronouns.
                const pronouns = pronounsByName.get(v.name);
                const drawn = nameRoll.replacementFor(v.name, {
                    surname: /^surnames/.test(v.categoryId),
                    ...(pronouns ? { pronouns } : {})
                });
                if (drawn && !usedNamesLower.has(drawn.toLowerCase())) pick = drawn;
            }
            if (!pick) pick = pool.find((item) => !usedNamesLower.has(item.toLowerCase()));
            if (!pick) {
                pick =
                    v.entityType === 'place'
                        ? `District ${usedNamesLower.size + 4} Annex`
                        : `Morgan Ellis ${usedNamesLower.size + 1}`;
            }
            renameMap[v.name] = pick;
            usedNamesLower.add(pick.toLowerCase());
            usedFallback = true;
        });
    }

    return { renameMap, usedFallback, remainingViolations: [] };
}
