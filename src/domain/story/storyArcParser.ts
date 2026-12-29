/**
 * @module domain/story/storyArcParser
 * Parses Story Arc Agent XML, JSON, or pre-parsed payloads into NormalizedStoryArc.
 */

import { DEFAULT_STORY_FORM } from '@/config/storyForms';
import type { CastEntityLike } from '@/domain/continuity/castMemberMatching';
import type { StoryForm } from '@/types';
import { extractTag, stripXmlTags } from '@/utils';
import { normalizeSecretVault } from './clues';
import {
    normalizeStoryArcObject,
    type CharacterArcEntry,
    type NarrativeThreadEntry,
    type NormalizedStoryArc
} from './storyArcNormalizer';

/** Parses the Story Arc agent's XML, JSON, or pre-parsed object response. */
export function parseStoryArcXml(
    text: unknown,
    form: StoryForm = DEFAULT_STORY_FORM,
    cast?: readonly CastEntityLike[]
): NormalizedStoryArc {
    const defaultResult: NormalizedStoryArc = {
        secret_vault: [],
        starting_value_state: '',
        ending_value_state: '',
        major_surprises_and_twists: '',
        core_thematic_argument: '',
        inciting_incident: '',
        character_arcs: [],
        threads: []
    };

    if (!text) return defaultResult;

    if (typeof text === 'object' && text !== null) {
        return normalizeStoryArcObject(text as Record<string, unknown>, '', form, cast);
    }

    if (typeof text !== 'string') return defaultResult;

    const trimmed = text.trim();
    let parsedJson: Record<string, unknown> | null = null;
    if (
        (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
        (trimmed.startsWith('[') && trimmed.endsWith(']'))
    ) {
        try {
            parsedJson = JSON.parse(trimmed) as Record<string, unknown>;
        } catch {
            // Fall through
        }
    }
    if (!parsedJson) {
        const jsonBlockMatch = text.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/i);
        if (jsonBlockMatch) {
            try {
                parsedJson = JSON.parse(jsonBlockMatch[1]) as Record<string, unknown>;
            } catch {
                // Fall through
            }
        }
    }
    if (parsedJson && typeof parsedJson === 'object') {
        return normalizeStoryArcObject(parsedJson, text, form, cast);
    }

    const globalArcMatch = /<global_arc(?:\s+[^>]*)?>([\s\S]*?)<\/global_arc>/i.exec(text);
    const globalArc = globalArcMatch ? globalArcMatch[1] : text;

    const extractField = (...tags: string[]): string => {
        for (const tag of tags) {
            const val = extractTag(globalArc, tag) || extractTag(text, tag);
            if (val && val.trim().length > 0) return val.trim();
        }
        return '';
    };

    const coreThematicArgument = extractField(
        'core_thematic_argument',
        'thematic_argument',
        'thematic_thesis',
        'core_theme',
        'theme'
    );
    const startingValueState = extractField(
        'starting_value_state',
        'starting_state',
        'initial_value_state',
        'start_state'
    );
    const endingValueState = extractField(
        'ending_value_state',
        'ending_state',
        'final_value_state',
        'end_state'
    );
    const incitingIncident = extractField('inciting_incident', 'inciting_event', 'catalyst', 'disruption');
    const counterforceEngine = extractField('counterforce_engine');
    const foundationalPayoffs = extractField('foundational_payoffs');
    const majorSurprisesAndTwists = extractField(
        'major_surprises_and_twists',
        'twists_and_surprises',
        'reversals',
        'major_twists',
        'surprises_and_twists',
        'twists'
    );

    const charArcs: CharacterArcEntry[] = [];
    const charArcsContainerMatch =
        /<(?:character_arcs|arcs|characters|char_arcs)(?:\s+[^>]*)?>([\s\S]*?)<\/(?:character_arcs|arcs|characters|char_arcs)>/i.exec(
            text
        );
    const charArcsXML = charArcsContainerMatch ? charArcsContainerMatch[1] : text;
    const arcRegex = /<(?:arc|character_arc|character)(?:\s+[^>]*)?>([\s\S]*?)<\/(?:arc|character_arc|character)>/gi;
    let arcMatch: RegExpExecArray | null;
    let arcIdx = 0;
    while ((arcMatch = arcRegex.exec(charArcsXML)) !== null) {
        const arcBlock = arcMatch[1];
        const fullArcTag = arcMatch[0];
        const charIdMatch = fullArcTag.match(/\b(?:id|character|char_id|name)=["']([^"']+)["']/i);
        const charId =
            extractTag(arcBlock, 'char_id') ||
            extractTag(arcBlock, 'character_id') ||
            extractTag(arcBlock, 'name') ||
            extractTag(arcBlock, 'character') ||
            (charIdMatch ? charIdMatch[1] : null) ||
            `C${arcIdx + 1}`;
        const description =
            extractTag(arcBlock, 'arc_description') ||
            extractTag(arcBlock, 'description') ||
            extractTag(arcBlock, 'desc') ||
            extractTag(arcBlock, 'summary') ||
            extractTag(arcBlock, 'journey') ||
            '';
        const lieBelieved =
            extractTag(arcBlock, 'lie_believed') ||
            extractTag(arcBlock, 'lie') ||
            extractTag(arcBlock, 'safety_habit') ||
            '';
        const truthNeeded = extractTag(arcBlock, 'truth_needed') || extractTag(arcBlock, 'truth') || '';
        const arcCatalyst = extractTag(arcBlock, 'arc_catalyst') || extractTag(arcBlock, 'catalyst') || '';
        const cornerRole = extractTag(arcBlock, 'corner_role') || extractTag(arcBlock, 'corner') || '';
        const webPressure =
            extractTag(arcBlock, 'web_pressure') ||
            extractTag(arcBlock, 'pressure') ||
            extractTag(arcBlock, 'four_corner_pressure') ||
            '';

        if (charId || description || lieBelieved || truthNeeded) {
            charArcs.push({
                char_id: charId,
                corner_role: cornerRole,
                web_pressure: webPressure,
                description:
                    description || 'Internal psychological shift confronting personal flaws and thematic tensions.',
                lie_believed: lieBelieved,
                truth_needed: truthNeeded,
                arc_catalyst: arcCatalyst
            });
            arcIdx++;
        }
    }

    const threads: NarrativeThreadEntry[] = [];
    const threadsContainerMatch =
        /<(?:narrative_threads|threads|plot_threads|story_threads|narrative_thread_list)(?:\s+[^>]*)?>([\s\S]*?)<\/(?:narrative_threads|threads|plot_threads|story_threads|narrative_thread_list)>/i.exec(
            text
        );
    const threadsSearchArea = threadsContainerMatch ? threadsContainerMatch[1] : text;

    const threadRegex = /<thread(?:\s+[^>]*)?>([\s\S]*?)<\/thread>/gi;
    let threadMatch: RegExpExecArray | null;
    let threadIdx = 0;
    while ((threadMatch = threadRegex.exec(threadsSearchArea)) !== null) {
        const threadBlock = threadMatch[1];
        const fullThreadTag = threadMatch[0];
        const idAttr = fullThreadTag.match(/\bid=["']([^"']+)["']/i);
        const nameAttr = fullThreadTag.match(/\b(?:name|title)=["']([^"']+)["']/i);

        const id =
            extractTag(threadBlock, 'thread_id') ||
            extractTag(threadBlock, 'id') ||
            (idAttr ? idAttr[1] : null) ||
            `T${threadIdx + 1}`;
        const name =
            extractTag(threadBlock, 'name') ||
            extractTag(threadBlock, 'thread_name') ||
            extractTag(threadBlock, 'title') ||
            (nameAttr ? nameAttr[1] : null) ||
            (threadIdx === 0
                ? 'Main Plot Thread (A-Story)'
                : threadIdx === 1
                  ? 'Relationship / Thematic Mirror (B-Story)'
                  : threadIdx === 2
                    ? 'Internal Arc (C-Story)'
                    : `Narrative Thread ${threadIdx + 1}`);
        const description =
            extractTag(threadBlock, 'description') ||
            extractTag(threadBlock, 'desc') ||
            extractTag(threadBlock, 'summary') ||
            extractTag(threadBlock, 'content') ||
            extractTag(threadBlock, 'details') ||
            stripXmlTags(threadBlock).trim();

        const collisionTradeoff = extractTag(threadBlock, 'collision_tradeoff').trim();

        threads.push({
            id: id.trim(),
            name: name.trim(),
            description: description.trim(),
            ...(collisionTradeoff ? { collision_tradeoff: collisionTradeoff } : {})
        });
        threadIdx++;
    }

    if (threads.length === 0) {
        const storyTagPatterns = [
            {
                pattern:
                    /<(?:a_story|a_plot|main_plot|main_thread)(?:\s+[^>]*)?>([\s\S]*?)<\/(?:a_story|a_plot|main_plot|main_thread)>/i,
                defaultId: 'T1',
                defaultName: 'Main Plot Thread (A-Story)'
            },
            {
                pattern:
                    /<(?:b_story|b_plot|relationship_subplot|thematic_mirror)(?:\s+[^>]*)?>([\s\S]*?)<\/(?:b_story|b_plot|relationship_subplot|thematic_mirror)>/i,
                defaultId: 'T2',
                defaultName: 'Relationship / Thematic Mirror (B-Story)'
            },
            {
                pattern:
                    /<(?:c_story|c_plot|internal_arc|character_thread)(?:\s+[^>]*)?>([\s\S]*?)<\/(?:c_story|c_plot|internal_arc|character_thread)>/i,
                defaultId: 'T3',
                defaultName: 'Internal Arc (C-Story)'
            },
            {
                pattern: /<(?:d_story|d_plot|foil_arc|subplot)(?:\s+[^>]*)?>([\s\S]*?)<\/(?:d_story|d_plot|foil_arc|subplot)>/i,
                defaultId: 'T4',
                defaultName: 'Foil / Subplot (D-Story)'
            }
        ];
        for (const item of storyTagPatterns) {
            const m = item.pattern.exec(text);
            if (m) {
                const inner = m[1];
                const name = extractTag(inner, 'name') || extractTag(inner, 'title') || item.defaultName;
                const desc =
                    extractTag(inner, 'description') ||
                    extractTag(inner, 'desc') ||
                    stripXmlTags(inner).trim();
                threads.push({
                    id: item.defaultId,
                    name: name.trim(),
                    description: desc.trim() || `${item.defaultName} driving key narrative dynamics.`
                });
            }
        }
    }

    if (threads.length === 0) {
        const numberedThreadRegex = /<thread[_-]?(\d+)(?:\s+[^>]*)?>([\s\S]*?)<\/thread[_-]?\1>/gi;
        let numMatch: RegExpExecArray | null;
        while ((numMatch = numberedThreadRegex.exec(threadsSearchArea)) !== null) {
            const num = numMatch[1];
            const inner = numMatch[2];
            const id = extractTag(inner, 'thread_id') || extractTag(inner, 'id') || `T${num}`;
            const name = extractTag(inner, 'name') || extractTag(inner, 'title') || `Thread ${num}`;
            const desc =
                extractTag(inner, 'description') || extractTag(inner, 'desc') || stripXmlTags(inner).trim();
            threads.push({
                id: id.trim(),
                name: name.trim(),
                description: desc.trim()
            });
        }
    }

    if (threads.length === 0 && threadsContainerMatch) {
        const listText = threadsContainerMatch[1];
        const lines = listText
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter((l) => l.length > 0);
        let listIdx = 0;
        for (const line of lines) {
            const lineMatch = line.match(
                /^(?:[-*•]|\d+[.)]|[A-D][.:-])\s*(?:\[?(T\d+)\]?[:\s-]*)?(?:([^:\n-]+)[:\s-]+)?\s*(.+)$/i
            );
            if (lineMatch && lineMatch[3] && lineMatch[3].length > 10) {
                const id = lineMatch[1] || `T${listIdx + 1}`;
                const name = lineMatch[2] ? lineMatch[2].trim() : `Thread ${listIdx + 1}`;
                const desc = lineMatch[3].trim();
                threads.push({ id, name, description: desc });
                listIdx++;
            }
        }
    }

    if (threads.length < 2) {
        const existingIds = new Set(threads.map((t) => String(t.id).toUpperCase()));
        const synthesized: NarrativeThreadEntry[] = [
            {
                id: 'T1',
                name: 'Main Plot Thread (A-Story)',
                description: incitingIncident
                    ? `External narrative arc catalyzed by: ${incitingIncident}. Stakes escalate toward the resolution of the core conflict.`
                    : 'Central external conflict and physical stakes driving the main plot forward.'
            },
            {
                id: 'T2',
                name: 'Relationship / Thematic Mirror (B-Story)',
                description: coreThematicArgument
                    ? `Interpersonal dynamics and relationship conflicts directly testing the thematic argument: "${coreThematicArgument}".`
                    : 'Key relationship subplot mirroring and complicating the external conflict through personal vulnerability.'
            },
            {
                id: 'T3',
                name: 'Internal Transformation (C-Story)',
                description:
                    startingValueState && endingValueState
                        ? `The protagonist's internal psychological shift from "${startingValueState}" to "${endingValueState}".`
                        : "The protagonist's internal psychological evolution from their core flaw/lie to hard-won truth."
            }
        ];

        for (const synthThread of synthesized) {
            if (threads.length >= 3) break;
            if (!existingIds.has(synthThread.id)) {
                threads.push(synthThread);
                existingIds.add(synthThread.id);
            }
        }
    }

    for (let i = 0; i < threads.length; i++) {
        if (!threads[i].id) threads[i].id = `T${i + 1}`;
        if (!threads[i].name) threads[i].name = `Thread ${i + 1}`;
        if (!threads[i].description) {
            threads[i].description = `Narrative progression for ${threads[i].name} advancing the dramatic tension and story arc.`;
        }
    }

    const rawSecrets: Array<Record<string, unknown>> = [];
    const vaultContainerMatch =
        /<(?:secret_vault|epistemic_ledger|secrets|vault)(?:\s+[^>]*)?>([\s\S]*?)<\/(?:secret_vault|epistemic_ledger|secrets|vault)>/i.exec(
            text
        );
    const vaultSearchArea = vaultContainerMatch ? vaultContainerMatch[1] : text;
    const secretRegex = /<(?:secret|mystery|twist_secret)(?:\s+[^>]*)?>([\s\S]*?)<\/(?:secret|mystery|twist_secret)>/gi;
    let secMatch: RegExpExecArray | null;
    let secIdx = 0;
    while ((secMatch = secretRegex.exec(vaultSearchArea)) !== null) {
        const sBlock = secMatch[1];
        const fullSecTag = secMatch[0];
        const idAttr = fullSecTag.match(/\bid=["']([^"']+)["']/i);
        const title = extractTag(sBlock, 'title') || extractTag(sBlock, 'name') || `Secret ${secIdx + 1}`;
        const category = extractTag(sBlock, 'category') || extractTag(sBlock, 'type') || 'plot_mystery';
        const truth =
            extractTag(sBlock, 'truth') ||
            extractTag(sBlock, 'revelation') ||
            extractTag(sBlock, 'description') ||
            title;
        const publicBelief =
            extractTag(sBlock, 'public_cover_story') ||
            extractTag(sBlock, 'cover_story') ||
            extractTag(sBlock, 'public_belief') ||
            'Established normal baseline belief.';
        const knownBy = extractTag(sBlock, 'known_by') || extractTag(sBlock, 'known_by_characters') || '';
        const concealedFrom =
            extractTag(sBlock, 'concealed_from') || extractTag(sBlock, 'concealed_from_characters') || '';
        const targetAct = extractTag(sBlock, 'reveal_target_act') || extractTag(sBlock, 'act');
        const targetSeq = extractTag(sBlock, 'reveal_target_sequence') || extractTag(sBlock, 'sequence');
        const introducedAtSeqRaw = Number(extractTag(sBlock, 'introduced_at_sequence') || 0);
        const climaxImpact = extractTag(sBlock, 'climax_impact').trim();

        const clueSchedule: Array<Record<string, unknown>> = [];
        const clueRegex = /<clue(?:\s+[^>]*)?>([\s\S]*?)<\/clue>/gi;
        let clueMatch: RegExpExecArray | null;
        while ((clueMatch = clueRegex.exec(sBlock)) !== null) {
            const cBlock = clueMatch[1];
            const fullClueTag = clueMatch[0];
            const seqAttr = fullClueTag.match(/\bsequence=["']?(\d+)["']?/i);
            const clueSeq = seqAttr ? Number(seqAttr[1]) : Number(extractTag(cBlock, 'sequence') || 0);
            const directive =
                extractTag(cBlock, 'behavioral_directive') ||
                extractTag(cBlock, 'directive') ||
                extractTag(cBlock, 'action') ||
                '';
            const reason =
                extractTag(cBlock, 'benign_reason') ||
                extractTag(cBlock, 'reason') ||
                extractTag(cBlock, 'rationale') ||
                'Everyday routine circumstance.';
            if (directive) {
                clueSchedule.push({
                    sequence_number: clueSeq,
                    behavioral_directive: directive,
                    benign_reason: reason,
                    seeded_in_prose: false
                });
            }
        }

        rawSecrets.push({
            id: (idAttr ? idAttr[1] : null) || `sec_${secIdx + 1}`,
            title,
            category,
            truth,
            public_cover_story: publicBelief,
            known_by: knownBy,
            concealed_from: concealedFrom,
            reveal_target_act: targetAct,
            reveal_target_sequence: targetSeq,
            ...(introducedAtSeqRaw > 1 ? { introduced_at_sequence: introducedAtSeqRaw } : {}),
            ...(climaxImpact ? { climax_impact: climaxImpact } : {}),
            clue_schedule: clueSchedule
        });
        secIdx++;
    }

    const secretVault = normalizeSecretVault(rawSecrets, {
        majorSurprisesAndTwists,
        characterArcs: charArcs,
        incitingIncident,
        form,
        cast
    });

    return {
        starting_value_state: startingValueState,
        ending_value_state: endingValueState,
        major_surprises_and_twists: majorSurprisesAndTwists,
        core_thematic_argument: coreThematicArgument,
        inciting_incident: incitingIncident,
        ...(counterforceEngine ? { counterforce_engine: counterforceEngine } : {}),
        ...(foundationalPayoffs ? { foundational_payoffs: foundationalPayoffs } : {}),
        character_arcs: charArcs,
        threads,
        secret_vault: secretVault
    };
}
