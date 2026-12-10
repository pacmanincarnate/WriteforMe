/**
 * @module domain/continuity/sequenceContextBuilder
 * Sanitized, ledger-grounded prompt context for Sequence and Act generation steps.
 */

import type { CastMember, Story } from '@/types';
import { safeEscapeRegex } from '@/utils';
import {
    buildCharacterArcsBlock,
    buildGenreToneBlocks,
    buildRelationshipFrictionBlock,
    buildStoryInfoBlock,
    formActForSequence,
    formOf,
    formatLoreForPrompt,
    formatSequenceCraftGuideXml,
    formatStoryFormXml,
    getAuthorNoteXml,
    sanitizeStoryContextForPosition
} from '@/domain/story';
import { formatContinuityLedgerForPrompt } from './ledger';
import type { ContinuityStoryState } from './ledger';

/** Builds sanitized, ledger-grounded prompt context for Sequence and Act generation steps. */
export function buildSequencePromptContext(
    storyToUse: Partial<Story> & ContinuityStoryState,
    nextRels: Record<string, Record<string, unknown>> | null | undefined,
    actsData: Array<Record<string, unknown>> | null | undefined,
    currentSeqNum = 1,
    relevantLore: unknown = null
): string {
    const rels =
        nextRels || (storyToUse.relationships as Record<string, Record<string, unknown>> | undefined) || {};
    const acts = (actsData || storyToUse.acts || []) as Array<Record<string, unknown>>;
    const form = formOf(storyToUse);
    const sanitizedStory = sanitizeStoryContextForPosition(
        storyToUse,
        formActForSequence(form, Number(currentSeqNum || 1)),
        Number(currentSeqNum || 1)
    );
    const loreBlocks = formatLoreForPrompt(sanitizedStory.world_primer, relevantLore);
    const sanitizedCast = (sanitizedStory.cast || []) as Array<
        CastMember & Record<string, unknown>
    >;

    return `${buildGenreToneBlocks(sanitizedStory.style)}

${loreBlocks ? `${loreBlocks}\n\n` : ''}${buildStoryInfoBlock(sanitizedStory, { fullStoryLabels: true })}

<active_character_profiles>
[EMOTIONAL TEMPERATURE: Write these characters as human beings who feel deeply. Their traits are not clinical diagnoses, but the messy result of lived experiences. Allow for genuine emotional warmth and irrational human complexity.]
${sanitizedCast
    .map((c) => {
        const roleBadge = c.corner_role ? ` [${c.corner_role}]` : '';
        const cornerDetails = [
            c.why_it_makes_sense ? `Why it makes sense: ${c.why_it_makes_sense}` : '',
            c.what_it_costs_them ? `Cost: ${c.what_it_costs_them}` : '',
            c.way_of_living ? `Way of living: ${c.way_of_living}` : '',
            c.why_it_is_appealing ? `Why it is appealing: ${c.why_it_is_appealing}` : '',
            c.shared_outlook ? `Shared outlook: ${c.shared_outlook}` : '',
            c.why_they_are_tempting ? `Why they are tempting: ${c.why_they_are_tempting}` : '',
            c.the_hidden_trap ? `Hidden trap: ${c.the_hidden_trap}` : '',
            c.how_they_ended_up ? `How they ended up: ${c.how_they_ended_up}` : '',
            c.human_sympathy ? `Human sympathy: ${c.human_sympathy}` : '',
            c.the_wake_up_call ? `Wake-up call: ${c.the_wake_up_call}` : ''
        ]
            .filter(Boolean)
            .join(' | ');
        return `- ${c.name} (${c.role}${roleBadge}): Safety Habit / Flaw: ${c.core_flaw || 'None'}, Core Yearning: ${c.core_desire || 'None'}${cornerDetails ? ` (${cornerDetails})` : ''}`;
    })
    .join('\n')}
</active_character_profiles>

${buildCharacterArcsBlock(sanitizedStory, { includeCornerRole: false })}

<character_relationships>
${buildRelationshipFrictionBlock(sanitizedCast, rels)}
</character_relationships>

<continuity_ledger>
${formatContinuityLedgerForPrompt(sanitizedStory, {
    sequence: Number(currentSeqNum || 1),
    activeCast: sanitizedCast
})}
</continuity_ledger>

<act_descriptions>
${acts
    .map((a) => {
        let mandateText = String(a.act_mandate || a.description || '');
        if (Array.isArray(sanitizedStory.secret_vault)) {
            sanitizedStory.secret_vault.forEach((sec) => {
                if (
                    sec.status !== 'revealed' &&
                    Number(sec.reveal_anchor?.act_number || 3) > Number(a.number)
                ) {
                    if (sec.truth && sec.truth.length > 8) {
                        mandateText = mandateText.replace(
                            new RegExp(safeEscapeRegex(sec.truth), 'gi'),
                            '[Crucial Turning Point Withheld]'
                        );
                    }
                    if (sec.title) {
                        mandateText = mandateText.replace(
                            new RegExp(safeEscapeRegex(sec.title), 'gi'),
                            '[Key Reversal Pending]'
                        );
                    }
                }
            });
        }
        const knots = Array.isArray(a.knots)
            ? (a.knots as Array<{ description?: string; interaction?: string }>)
                  .map((k) => `${k.description} (${k.interaction})`)
                  .join('; ')
            : '';
        return `## Act ${a.number}: ${a.title}\nMandate: ${mandateText}\nWorld Developments: ${a.world_building_developments || ''}\nKnots: ${knots}`;
    })
    .join('\n\n')}
</act_descriptions>
${getAuthorNoteXml(sanitizedStory)}

${formatStoryFormXml(form)}

${formatSequenceCraftGuideXml(form)}`;
}
