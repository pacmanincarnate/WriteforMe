/**
 * @module domain/validation/actCompletenessNormalizer
 * Output completeness normalizer for Act Agent mandate headings and thread status coverage.
 */

import type { CastMember } from '@/types';
import { escapeRegExp, extractTag } from '@/utils';
import { actSequenceRange, formOf, parseActNumber } from '@/domain/story';

export interface CompletenessContext {
    core_thematic_argument?: string;
    concept?: string;
    status_quo?: string;
    threads?: Array<{ id: string; name: string; description?: string }>;
    cast?: Array<CastMember & { corner_role?: string }>;
    startingCast?: Array<CastMember & { corner_role?: string }>;
    character_arcs?: Array<{ lie_believed?: string; truth_needed?: string }>;
    [key: string]: unknown;
}

export interface CompletenessReport {
    rawOutput: string;
    repaired: boolean;
    repairs: string[];
}

/**
 * Normalizes harmless markdown heading formatting variants inside `<act_mandate>`
 * (for example `### THEMATIC AND STRUCTURAL FUNCTION:` -> `- **THEMATIC & STRUCTURAL FUNCTION:**`)
 * without ever synthesizing or appending stock boilerplate text.
 */
export function normalizeActHeadingFormatting(rawOutput: unknown): CompletenessReport {
    if (!rawOutput || typeof rawOutput !== 'string') {
        return { rawOutput: String(rawOutput || ''), repaired: false, repairs: [] };
    }
    const headingPatterns: Array<[RegExp, string]> = [
        [
            /(?:^|\n)\s*(?:#{1,4}\s*)?(?:-\s*)?(?:\*\*)?THEMATIC\s*(?:&amp;|&|AND)\s*STRUCTURAL\s*FUNCTION(?:\*\*)?\s*:?\s*(?:\*\*)?/gi,
            '\n- **THEMATIC & STRUCTURAL FUNCTION:**'
        ],
        [
            /(?:^|\n)\s*(?:#{1,4}\s*)?(?:-\s*)?(?:\*\*)?DRAMATIC\s*ARC\s*(?:&amp;|&|AND)\s*PACING\s*CURVES(?:\*\*)?\s*:?\s*(?:\*\*)?/gi,
            '\n- **DRAMATIC ARC & PACING CURVES:**'
        ],
        [
            /(?:^|\n)\s*(?:#{1,4}\s*)?(?:-\s*)?(?:\*\*)?THREAD\s*PROGRESSION\s*(?:&amp;|&|AND)\s*CONVERGENCE(?:\*\*)?\s*:?\s*(?:\*\*)?/gi,
            '\n- **THREAD PROGRESSION & CONVERGENCE:**'
        ],
        [
            /(?:^|\n)\s*(?:#{1,4}\s*)?(?:-\s*)?(?:\*\*)?CHARACTER\s*(?:&amp;|&|AND)\s*PSYCHOLOGICAL\s*JOURNEY(?:\*\*)?\s*:?\s*(?:\*\*)?/gi,
            '\n- **CHARACTER & PSYCHOLOGICAL JOURNEY:**'
        ],
        [
            /(?:^|\n)\s*(?:#{1,4}\s*)?(?:-\s*)?(?:\*\*)?ANTICIPATED\s*ISSUES\s*(?:&amp;|&|AND)\s*CRITICAL\s*CONSTRAINTS(?:\*\*)?\s*:?\s*(?:\*\*)?/gi,
            '\n- **ANTICIPATED ISSUES & CRITICAL CONSTRAINTS:**'
        ]
    ];

    let updated = rawOutput;
    const repairs: string[] = [];
    for (const [pattern, canonical] of headingPatterns) {
        const next = updated.replace(pattern, canonical);
        if (next !== updated) {
            repairs.push(`Normalized heading format to ${canonical.trim()}`);
            updated = next;
        }
    }
    return { rawOutput: updated, repaired: updated !== rawOutput, repairs };
}

/** Ensures every act includes the 5 required mandate headings and `<thread_statuses_at_end>` coverage. */
export function ensureActOutputCompleteness(
    rawOutput: unknown,
    storyContext: CompletenessContext = {}
): CompletenessReport {
    if (!rawOutput || typeof rawOutput !== 'string') {
        return { rawOutput: String(rawOutput || ''), repaired: false, repairs: [] };
    }

    let updatedOutput = rawOutput;
    const repairs: string[] = [];
    const form = formOf(storyContext);
    /** The form's act with this number; a number past the end is the last act. */
    const formAct = (num: number) =>
        form.acts[Math.min(form.acts.length, Math.max(1, num)) - 1];
    /** 1 for the opening act, 3 for the last act, 2 for every act between. */
    const actSlot = (num: number): number =>
        num >= form.acts.length ? 3 : num <= 1 ? 1 : 2;
    const requiredHeadings = [
        {
            key: 'THEMATIC & STRUCTURAL FUNCTION',
            regex: /\*\*THEMATIC\s*(?:&amp;|&|AND)\s*STRUCTURAL\s*FUNCTION:\*\*/i,
            synthesize: (num: number) => {
                const actNum = actSlot(num);
                const theme = storyContext.core_thematic_argument || 'the central thematic argument';
                if (actNum === 1)
                    return `- **THEMATIC & STRUCTURAL FUNCTION:** Establish Todorov equilibrium and initial status quo, introducing the central thematic argument: "${theme}". Act I maps the disruptions that shatter the opening balance and commit the characters to the core conflict.`;
                if (actNum === 2)
                    return `- **THEMATIC & STRUCTURAL FUNCTION:** Drive narrative disequilibrium, escalating the thematic conflict and testing the core argument against escalating external and internal crises across the 4-sequence midsection.`;
                return `- **THEMATIC & STRUCTURAL FUNCTION:** Guide the narrative toward ultimate thematic synthesis, resolving disequilibrium into a transformed new equilibrium and providing cathartic resolution of "${theme}".`;
            }
        },
        {
            key: 'DRAMATIC ARC & PACING CURVES',
            regex: /\*\*DRAMATIC\s*ARC\s*(?:&amp;|&|AND)\s*PACING\s*CURVES:\*\*/i,
            synthesize: (num: number) => {
                const actNum = actSlot(num);
                const act = formAct(num);
                const path = act.sequences
                    .map((seq) => `${seq.function} (Sequence ${seq.number})`)
                    .join(', then ');
                if (actNum === 3)
                    return `- **DRAMATIC ARC & PACING CURVES:** Pacing accelerates through ${path} toward the resonant denouement and transformed resolution.`;
                return `- **DRAMATIC ARC & PACING CURVES:** Pacing moves through ${path}, to an irreversible turn at the act break.`;
            }
        },
        {
            key: 'THREAD PROGRESSION & CONVERGENCE',
            regex: /\*\*THREAD\s*PROGRESSION\s*(?:&amp;|&|AND)\s*CONVERGENCE:\*\*/i,
            synthesize: (num: number) => {
                const actNum = actSlot(num);
                const threadNames =
                    (storyContext.threads || []).map((t) => `${t.id} (${t.name})`).join(', ') ||
                    'primary and secondary threads';
                if (actNum === 1)
                    return `- **THREAD PROGRESSION & CONVERGENCE:** Introduces and weaves active narrative threads (${threadNames}), establishing the initial stakes and potential fault lines.`;
                if (actNum === 2)
                    return `- **THREAD PROGRESSION & CONVERGENCE:** Intersects all active narrative threads (${threadNames}) at high-friction knots, forcing subplot collisions and compounding crises.`;
                return `- **THREAD PROGRESSION & CONVERGENCE:** Drives all remaining narrative threads (${threadNames}) to conclusive convergence and definitive thematic resolution.`;
            }
        },
        {
            key: 'CHARACTER & PSYCHOLOGICAL JOURNEY',
            regex: /\*\*CHARACTER\s*(?:&amp;|&|AND)\s*PSYCHOLOGICAL\s*JOURNEY:\*\*/i,
            synthesize: (num: number) => {
                const actNum = actSlot(num);
                const leadChar =
                    storyContext.cast && storyContext.cast[0]
                        ? storyContext.cast[0].name
                        : 'the protagonist';
                const charArc =
                    storyContext.character_arcs && storyContext.character_arcs[0]
                        ? storyContext.character_arcs[0]
                        : null;
                const lie = charArc?.lie_believed || 'their defensive self-deception';
                const truth = charArc?.truth_needed || 'the necessary truth';
                if (actNum === 1)
                    return `- **CHARACTER & PSYCHOLOGICAL JOURNEY:** Explores ${leadChar}'s initial worldview, grounded in the lie believed ("${lie}"), which begins to fracture under early pressure.`;
                if (actNum === 2)
                    return `- **CHARACTER & PSYCHOLOGICAL JOURNEY:** Strips away ${leadChar}'s defenses as the lie believed ("${lie}") proves untenable, pushing them toward breakdown and the precipice of growth.`;
                return `- **CHARACTER & PSYCHOLOGICAL JOURNEY:** ${leadChar} finally embraces the truth needed ("${truth}"), enabling psychological breakthrough, synthesis, and self-actualization.`;
            }
        },
        {
            key: 'ANTICIPATED ISSUES & CRITICAL CONSTRAINTS',
            regex: /\*\*ANTICIPATED\s*ISSUES\s*(?:&amp;|&|AND)\s*CRITICAL\s*CONSTRAINTS:\*\*/i,
            synthesize: (num: number) => {
                const actNum = actSlot(num);
                if (actNum === 1)
                    return `- **ANTICIPATED ISSUES & CRITICAL CONSTRAINTS:** Guard against exposition heavy pacing; ensure ${actSequenceRange(formAct(num))} establish immediate active stakes without informational stagnation.`;
                if (actNum === 2)
                    return `- **ANTICIPATED ISSUES & CRITICAL CONSTRAINTS:** Guard against the saggy middle; ensure the Midpoint shift fundamentally alters the nature of the protagonist's struggle and raises irreversible stakes.`;
                return `- **ANTICIPATED ISSUES & CRITICAL CONSTRAINTS:** Guard against anti-climactic resolution; ensure the climactic climax demands genuine sacrifice and every active thread earns its payoff.`;
            }
        }
    ];

    const actBlockRegex = /<act(?:\s+[^>]*)?>([\s\S]*?)<\/act>/gi;
    let actMatch: RegExpExecArray | null;
    while ((actMatch = actBlockRegex.exec(updatedOutput)) !== null) {
        const fullActTag = actMatch[0];
        const actInner = actMatch[1];
        const rawNum = extractTag(actInner, 'number') || '1';
        const actNum = parseActNumber(rawNum);

        const mandateMatch = /<act_mandate(?:\s+[^>]*)?>([\s\S]*?)<\/act_mandate>/i.exec(actInner);
        if (mandateMatch) {
            let mandateText = mandateMatch[1];
            let mandateChanged = false;

            for (const req of requiredHeadings) {
                if (!req.regex.test(mandateText)) {
                    const synthLine = req.synthesize(actNum);
                    mandateText = mandateText.trim() + '\n        ' + synthLine;
                    mandateChanged = true;
                    repairs.push(`Act ${actNum} mandate: added missing heading [${req.key}]`);
                }
            }

            if (mandateChanged) {
                const newActInner = actInner.replace(
                    mandateMatch[0],
                    `<act_mandate>\n        ${mandateText.trim()}\n      </act_mandate>`
                );
                updatedOutput = updatedOutput.replace(fullActTag, `<act>\n${newActInner.trim()}\n    </act>`);
            }
        } else {
            const syntheticMandate = requiredHeadings.map((h) => `        ${h.synthesize(actNum)}`).join('\n');
            const newActInner =
                actInner.trim() + `\n      <act_mandate>\n${syntheticMandate}\n      </act_mandate>`;
            updatedOutput = updatedOutput.replace(fullActTag, `<act>\n${newActInner.trim()}\n    </act>`);
            repairs.push(`Act ${actNum}: synthesized missing <act_mandate> with all 5 required headings`);
        }
    }

    const threads = Array.isArray(storyContext.threads) ? storyContext.threads : [];
    if (threads.length > 0) {
        const threadStatusesMatch =
            /<thread_statuses_at_end(?:\s+[^>]*)?>([\s\S]*?)<\/thread_statuses_at_end>/i.exec(
                updatedOutput
            );
        if (threadStatusesMatch) {
            let tsContent = threadStatusesMatch[1];
            let tsChanged = false;

            for (const t of threads) {
                const threadIdRegex = new RegExp(`<thread_id>\\s*${escapeRegExp(t.id)}\\s*<\\/thread_id>`, 'i');
                if (!threadIdRegex.test(tsContent)) {
                    const newStatusBlock = `\n    <thread_status>\n      <thread_id>${t.id}</thread_id>\n      <status>Thread "${t.name}" active; escalates through middle sequences toward act resolution.</status>\n    </thread_status>`;
                    tsContent += newStatusBlock;
                    tsChanged = true;
                    repairs.push(`thread_statuses_at_end: added missing status for thread ${t.id} (${t.name})`);
                }
            }

            if (tsChanged) {
                updatedOutput = updatedOutput.replace(
                    threadStatusesMatch[0],
                    `<thread_statuses_at_end>${tsContent}\n  </thread_statuses_at_end>`
                );
            }
        } else {
            const newBlock =
                `<thread_statuses_at_end>\n` +
                threads
                    .map(
                        (t) =>
                            `    <thread_status>\n      <thread_id>${t.id}</thread_id>\n      <status>Thread "${t.name}" active; integrated across macro narrative acts.</status>\n    </thread_status>`
                    )
                    .join('\n') +
                `\n  </thread_statuses_at_end>`;

            if (updatedOutput.includes('</acts>')) {
                updatedOutput = updatedOutput.replace('</acts>', `</acts>\n\n  ${newBlock}`);
            } else if (updatedOutput.includes('</response>')) {
                updatedOutput = updatedOutput.replace('</response>', `  ${newBlock}\n</response>`);
            } else {
                updatedOutput += `\n${newBlock}`;
            }
            repairs.push(`Synthesized complete missing <thread_statuses_at_end> for ${threads.length} threads`);
        }
    }

    return {
        rawOutput: updatedOutput,
        repaired: repairs.length > 0,
        repairs
    };
}
