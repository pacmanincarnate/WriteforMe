/**
 * @module pipeline/proseCastBlocks
 * Cast-facing prompt blocks: character sheets, full character interviews (POV-first),
 * and humanized `<scene_cast>` profiles. Zero `<vocal_cadence>` is ever emitted here.
 */

import { desiresOf, normalizeCastBoard, sideLine, sideOfMember } from '@/domain/cast';
import { characterSheetBlock } from '@/domain/imports';
import type {
    CanonicalInterviewsBlockOptions,
    ProseContextCastMember,
    ProseContextStoryInput
} from './proseContextTypes';

const CORNER_ROLE_LABELS: Record<string, string> = {
    MAIN_CHARACTER: 'Protagonist',
    THE_CHALLENGER: 'Challenger (opposing worldview)',
    THE_COMFORTER: 'Comforter (protective ally)',
    THE_WARNING: 'Cautionary mirror'
};

function humanizeCornerRole(rawRole: string): string {
    const trimmed = String(rawRole || '').trim();
    if (!trimmed) return '';
    const mapped = CORNER_ROLE_LABELS[trimmed.toUpperCase()];
    if (mapped) return mapped;
    if (/^[A-Z0-9_]+$/.test(trimmed)) {
        return trimmed
            .toLowerCase()
            .split('_')
            .filter(Boolean)
            .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
            .join(' ');
    }
    return trimmed;
}

function formatCharacterCard(
    ch: ProseContextCastMember,
    castBoard: ReturnType<typeof normalizeCastBoard>,
    storyToUse: ProseContextStoryInput,
    index?: number
): string {
    const flaw = ch.core_flaw || ch.details?.history || '';
    const wants = desiresOf(
        storyToUse as { user_edited?: Record<string, boolean | undefined> },
        ch,
        index
    );
    const lastingDesire = wants.lasting || (typeof ch.core_desire === 'string' ? ch.core_desire.trim() : '');
    const stands = sideLine(sideOfMember(castBoard, ch));
    const appearance =
        typeof ch.details?.appearance === 'string' ? ch.details.appearance.trim() : '';
    const roleLabel = String(ch.role || 'Character').trim();
    const dramaticRole = humanizeCornerRole(String(ch.corner_role || ''));

    const lines = [`- ${ch.name || 'Character'} (${roleLabel})`];
    if (stands) lines.push(`  Allegiance: ${stands}`);
    if (typeof ch.summary === 'string' && ch.summary.trim()) {
        lines.push(`  Summary: ${ch.summary.trim()}`);
    }
    if (appearance) lines.push(`  Appearance: ${appearance}`);
    if (dramaticRole && dramaticRole.toLowerCase() !== roleLabel.toLowerCase()) {
        lines.push(`  Dramatic Role: ${dramaticRole}`);
    }
    if (flaw) lines.push(`  Core Flaw / Defense: ${flaw}`);
    if (lastingDesire) lines.push(`  Core Desire: ${lastingDesire}`);
    if (wants.now) lines.push(`  Immediate Pursuit: ${wants.now}`);
    if (ch.why_it_makes_sense) lines.push(`  Why their stance makes sense to them: ${ch.why_it_makes_sense}`);
    if (ch.what_it_costs_them) lines.push(`  What it costs them: ${ch.what_it_costs_them}`);
    if (ch.way_of_living) lines.push(`  Way of living: ${ch.way_of_living}`);
    if (ch.why_it_is_appealing) lines.push(`  Appeal: ${ch.why_it_is_appealing}`);
    if (ch.shared_outlook) lines.push(`  Shared outlook: ${ch.shared_outlook}`);
    if (ch.why_they_are_tempting) lines.push(`  Temptation: ${ch.why_they_are_tempting}`);
    if (ch.the_hidden_trap) lines.push(`  Blind spot: ${ch.the_hidden_trap}`);
    if (ch.how_they_ended_up) lines.push(`  Where this path led: ${ch.how_they_ended_up}`);
    if (ch.human_sympathy) lines.push(`  Human sympathy: ${ch.human_sympathy}`);
    if (ch.the_wake_up_call) lines.push(`  Turning pressure: ${ch.the_wake_up_call}`);
    return lines.join('\n');
}

/**
 * Renders `<scene_cast>` from an already-sanitized cast array using plain editorial labels
 * (no Truby jargon tags and no `<vocal_cadence>`). Splits into `<pov_profile>` and `<other_cast>`
 * in First Person / Close Third when the POV character is present.
 */
export function buildActiveCharacterProfilesBlock(
    sanitizedActiveCast: ProseContextCastMember[],
    storyToUse: ProseContextStoryInput,
    castBoard: ReturnType<typeof normalizeCastBoard>,
    options: { povName?: string; povMode?: 'first' | 'close_third' | 'omniscient' } = {}
): string {
    const validCast = (sanitizedActiveCast || []).filter(Boolean);
    if (validCast.length === 0) return '';

    const povLower = String(options.povName || '').trim().toLowerCase();
    const shouldSplitByPov =
        options.povMode !== 'omniscient' &&
        Boolean(povLower) &&
        validCast.some((ch) => String(ch.name || '').trim().toLowerCase() === povLower);

    if (!shouldSplitByPov) {
        const cards = validCast.map((ch, idx) => formatCharacterCard(ch, castBoard, storyToUse, idx));
        return `<scene_cast>\n${cards.join('\n\n')}\n</scene_cast>`;
    }

    const povMembers = validCast.filter(
        (ch) => String(ch.name || '').trim().toLowerCase() === povLower
    );
    const otherMembers = validCast.filter(
        (ch) => String(ch.name || '').trim().toLowerCase() !== povLower
    );

    const parts: string[] = [
        `<pov_profile>\n${povMembers.map((ch) => formatCharacterCard(ch, castBoard, storyToUse)).join('\n\n')}\n</pov_profile>`
    ];
    if (otherMembers.length > 0) {
        parts.push(`<other_cast>
Show other characters' flaws, desires, and blind spots strictly through spoken dialogue, timing, and outward behavior—never state their private thoughts as fact.
${otherMembers.map((ch) => formatCharacterCard(ch, castBoard, storyToUse)).join('\n\n')}
</other_cast>`);
    }
    return `<scene_cast>\n${parts.join('\n\n')}\n</scene_cast>`;
}

/**
 * Formats `<character_sheets>` (when present) and `<character_interviews>` (always full
 * interviews for active cast, ordered POV-first, with zero `<vocal_cadence>`).
 */
export function buildCanonicalInterviewsBlock(
    sanitizedActiveCast: Array<ProseContextCastMember | null | undefined>,
    options: CanonicalInterviewsBlockOptions = {}
): string {
    const {
        includeSheets = true,
        includeMandate = true,
        povName = '',
        povMode = 'close_third',
        interviewFilter
    } = options;

    const validCast = (sanitizedActiveCast || []).filter((ch): ch is ProseContextCastMember => Boolean(ch));
    const povLower = String(povName || '').trim().toLowerCase();

    const orderedCast =
        povMode !== 'omniscient' && povLower
            ? [
                  ...validCast.filter((ch) => String(ch.name || '').trim().toLowerCase() === povLower),
                  ...validCast.filter((ch) => String(ch.name || '').trim().toLowerCase() !== povLower)
              ]
            : validCast;

    const interviews = orderedCast
        .filter((ch) => !interviewFilter || interviewFilter(ch))
        .map((ch) => {
            const rawInterview =
                ch.details?.deep_profile ||
                ch.deep_profile ||
                ch.details?.personality ||
                '';
            if (!rawInterview || rawInterview.length < 20) return '';
            const isPov =
                povMode !== 'omniscient' &&
                Boolean(povLower) &&
                String(ch.name || '').trim().toLowerCase() === povLower;
            const roleAttr =
                povMode === 'omniscient'
                    ? 'present'
                    : isPov
                      ? 'pov_character'
                      : 'other_present';
            return `<interview name="${ch.name || 'Character'}" role="${roleAttr}">\n${rawInterview}\n</interview>`;
        })
        .filter(Boolean)
        .join('\n\n');

    const rawSheets = includeSheets
        ? orderedCast
              .map((ch) => characterSheetBlock(ch))
              .filter(Boolean)
              .join('')
        : '';
    const sheetsBlock = rawSheets.trim()
        ? `<character_sheets>\n${rawSheets.trim()}\n</character_sheets>\n`
        : '';

    const headerNote = includeMandate
        ? povMode === 'omniscient'
            ? 'Use each character’s interview below to anchor their spoken voice, vocabulary, and mannerisms. Channel their rhythm and attitude into fresh phrasing for this scene rather than copying metaphors or lines verbatim from the interview.\n'
            : 'Use the pov_character interview to guide the scene’s narrative filter, thoughts, and voice; use other_present interviews to anchor their spoken dialogue and outward mannerisms. Channel their rhythm and attitude into fresh phrasing for this scene rather than copying metaphors or lines verbatim from the interview.\n'
        : '';

    const interviewsBlock = interviews
        ? `<character_interviews>\n${headerNote}${interviews}\n</character_interviews>\n`
        : '';

    return `${sheetsBlock}${interviewsBlock}`;
}
