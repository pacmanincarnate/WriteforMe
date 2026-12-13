/**
 * @module domain/validation/arcCompletenessNormalizer
 * Output completeness normalizer for Story Arc XML blocks, threads, and character arcs.
 */

import { findCastMember } from '@/domain/continuity/castMemberMatching';
import type { CastMember } from '@/types';
import type { CompletenessContext, CompletenessReport } from './actCompletenessNormalizer';

/** Ensures `<global_arc>`, `<narrative_threads>`, and per-character `<character_arcs>` tags are complete. */
export function ensureStoryArcOutputCompleteness(
    rawOutput: unknown,
    storyContext: CompletenessContext = {}
): CompletenessReport {
    let updatedOutput = typeof rawOutput === 'string' ? rawOutput.trim() : '';
    const repairs: string[] = [];

    if (!updatedOutput) {
        return { rawOutput: '', repaired: false, repairs: [] };
    }

    const esc = (str: unknown): string => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    if (!/<response(?:\s+[^>]*)?>/i.test(updatedOutput)) {
        updatedOutput = `<response>\n${updatedOutput}\n</response>`;
        repairs.push('Wrapped story arc in <response> root tag');
    }

    const cast = Array.isArray(storyContext.cast)
        ? storyContext.cast
        : Array.isArray(storyContext.startingCast)
          ? storyContext.startingCast
          : [];
    const concept = storyContext.concept || '';

    if (/<global_arc(?:\s+[^>]*)?>/i.test(updatedOutput) && !/<\/global_arc>/i.test(updatedOutput)) {
        if (/<narrative_threads(?:\s+[^>]*)?>/i.test(updatedOutput)) {
            updatedOutput = updatedOutput.replace(/(<narrative_threads(?:\s+[^>]*)?>)/i, '</global_arc>\n\n$1');
            repairs.push('Closed unclosed <global_arc> before <narrative_threads>');
        } else if (/<character_arcs(?:\s+[^>]*)?>/i.test(updatedOutput)) {
            updatedOutput = updatedOutput.replace(/(<character_arcs(?:\s+[^>]*)?>)/i, '</global_arc>\n\n$1');
            repairs.push('Closed unclosed <global_arc> before <character_arcs>');
        } else if (/<\/response>/i.test(updatedOutput)) {
            updatedOutput = updatedOutput.replace(/<\/response>/i, '</global_arc>\n</response>');
            repairs.push('Closed unclosed <global_arc> before </response>');
        } else {
            updatedOutput += '\n</global_arc>';
            repairs.push('Appended missing </global_arc>');
        }
    }

    let globalArcMatch = /<global_arc(?:\s+[^>]*)?>([\s\S]*?)<\/global_arc>/i.exec(updatedOutput);
    let globalArcContent = globalArcMatch ? globalArcMatch[1] : null;

    const protagonistName = cast[0] && cast[0].name ? cast[0].name : 'the protagonist';
    const protagFlaw =
        cast[0] && cast[0].core_flaw ? cast[0].core_flaw : 'fear of vulnerability and defensive detachment';
    const protagDesire =
        cast[0] && cast[0].core_desire ? cast[0].core_desire : 'authentic purpose and moral truth';

    const requiredGlobalFields = [
        {
            tag: 'core_thematic_argument',
            synthesize: () =>
                concept
                    ? 'True agency and connection demand confronting vulnerable truth rather than seeking protective validation.'
                    : 'Authentic agency demands confronting uncomfortable truth rather than clinging to protective illusions.'
        },
        {
            tag: 'starting_value_state',
            synthesize: () =>
                `${protagonistName} is governed by ${protagFlaw}, trapped in defensive isolation and false certainty.`
        },
        {
            tag: 'ending_value_state',
            synthesize: () =>
                `${protagonistName} achieves ${protagDesire}, embracing vulnerability and shared conviction over personal fear.`
        },
        {
            tag: 'inciting_incident',
            synthesize: () =>
                concept
                    ? `A profound disruption forces ${protagonistName} out of equilibrium: ${concept.slice(0, 150)}...`
                    : `An irreversible catalytic event shatters the established status quo and forces ${protagonistName} into active struggle.`
        },
        {
            tag: 'major_surprises_and_twists',
            synthesize: () =>
                `1. Major Reversal: A perceived adversary reveals a deeper systemic truth, upending ${protagonistName}'s initial strategy.\n2. Major Reversal: The sacrifice intended to achieve victory reveals that the true obstacle was internal all along.`
        }
    ];

    if (
        !globalArcContent &&
        (/<core_thematic_argument/i.test(updatedOutput) || /<starting_value_state/i.test(updatedOutput))
    ) {
        const extractedFields: string[] = [];
        for (const req of requiredGlobalFields) {
            const tagRegex = new RegExp(`<${req.tag}(?:\\s+[^>]*)?>([\\s\\S]*?)<\\/${req.tag}>`, 'i');
            const match = tagRegex.exec(updatedOutput);
            if (match && match[1].trim()) {
                extractedFields.push(`    <${req.tag}>${match[1].trim()}</${req.tag}>`);
            } else {
                extractedFields.push(`    <${req.tag}>${req.synthesize()}</${req.tag}>`);
                repairs.push(`global_arc: synthesized missing <${req.tag}>`);
            }
        }
        const synthesizedArc = `  <global_arc>\n${extractedFields.join('\n')}\n  </global_arc>`;
        for (const req of requiredGlobalFields) {
            const tagRegex = new RegExp(`<${req.tag}(?:\\s+[^>]*)?>[\\s\\S]*?<\\/${req.tag}>`, 'gi');
            updatedOutput = updatedOutput.replace(tagRegex, '');
        }
        if (/<narrative_threads/i.test(updatedOutput)) {
            updatedOutput = updatedOutput.replace(/(<narrative_threads(?:\s+[^>]*)?>)/i, `${synthesizedArc}\n\n$1`);
        } else if (/<character_arcs/i.test(updatedOutput)) {
            updatedOutput = updatedOutput.replace(/(<character_arcs(?:\s+[^>]*)?>)/i, `${synthesizedArc}\n\n$1`);
        } else {
            updatedOutput = updatedOutput.replace(/<response(?:\s+[^>]*)?>/i, `<response>\n${synthesizedArc}\n`);
        }
        repairs.push('Wrapped existing loose global arc fields inside <global_arc>');
        globalArcMatch = /<global_arc(?:\s+[^>]*)?>([\s\S]*?)<\/global_arc>/i.exec(updatedOutput);
        globalArcContent = globalArcMatch ? globalArcMatch[1] : null;
    }

    if (globalArcContent !== null && globalArcMatch) {
        let arcChanged = false;
        for (const req of requiredGlobalFields) {
            const fieldRegex = new RegExp(`<${req.tag}(?:\\s+[^>]*)?>([\\s\\S]*?)<\\/${req.tag}>`, 'i');
            const match = fieldRegex.exec(globalArcContent);
            if (!match || !match[1].trim()) {
                const synthesizedVal = req.synthesize();
                if (match && !match[1].trim()) {
                    globalArcContent = globalArcContent.replace(
                        match[0],
                        `<${req.tag}>${synthesizedVal}</${req.tag}>`
                    );
                } else {
                    globalArcContent += `\n    <${req.tag}>${synthesizedVal}</${req.tag}>`;
                }
                arcChanged = true;
                repairs.push(`global_arc: synthesized missing <${req.tag}>`);
            }
        }
        if (arcChanged) {
            updatedOutput = updatedOutput.replace(
                globalArcMatch[0],
                `<global_arc>${globalArcContent}\n  </global_arc>`
            );
        }
    } else {
        const fieldsXml = requiredGlobalFields.map((f) => `    <${f.tag}>${f.synthesize()}</${f.tag}>`).join('\n');
        const newGlobalArc = `  <global_arc>\n${fieldsXml}\n  </global_arc>`;
        if (updatedOutput.includes('<narrative_threads>')) {
            updatedOutput = updatedOutput.replace(
                '<narrative_threads>',
                `${newGlobalArc}\n\n  <narrative_threads>`
            );
        } else if (updatedOutput.includes('<character_arcs>')) {
            updatedOutput = updatedOutput.replace(
                '<character_arcs>',
                `${newGlobalArc}\n\n  <character_arcs>`
            );
        } else {
            updatedOutput = updatedOutput.replace(/<response(?:\s+[^>]*)?>/i, `<response>\n${newGlobalArc}\n`);
        }
        repairs.push('Synthesized complete missing <global_arc> block');
    }

    const threadsMatch = /<narrative_threads(?:\s+[^>]*)?>([\s\S]*?)<\/narrative_threads>/i.exec(
        updatedOutput
    );
    let threadsContent = threadsMatch ? threadsMatch[1] : null;

    const canonicalThreads = [
        {
            id: 'T1',
            name: 'Main Plot Thread (A-Story)',
            description: concept
                ? `The central external conflict driving the narrative forward: ${concept.slice(0, 160)}.`
                : 'The primary external stakes and driving conflict across the macro narrative.'
        },
        {
            id: 'T2',
            name: 'Relationship / Thematic Mirror (B-Story)',
            description:
                'Interpersonal relationship dynamic that directly tests, mirrors, and challenges the core thematic argument.'
        },
        {
            id: 'T3',
            name: 'Internal Arc (C-Story)',
            description: `${protagonistName}'s psychological journey from the lie (${protagFlaw}) to internal truth and self-reckoning.`
        }
    ];

    if (threadsContent !== null && threadsMatch) {
        let threadsChanged = false;
        for (const ct of canonicalThreads) {
            const threadIdRegex = new RegExp(`<thread_id>\\s*${esc(ct.id)}\\s*<\\/thread_id>`, 'i');
            if (!threadIdRegex.test(threadsContent)) {
                const altRegex =
                    ct.id === 'T1'
                        ? /<(?:a_story|main_plot|main_thread)>/i
                        : ct.id === 'T2'
                          ? /<(?:b_story|relationship_subplot|thematic_mirror)>/i
                          : /<(?:c_story|internal_arc|character_thread)>/i;
                if (!altRegex.test(threadsContent)) {
                    threadsContent += `\n    <thread>\n      <thread_id>${ct.id}</thread_id>\n      <name>${ct.name}</name>\n      <description>${ct.description}</description>\n    </thread>`;
                    threadsChanged = true;
                    repairs.push(`narrative_threads: synthesized missing thread ${ct.id} (${ct.name})`);
                }
            }
        }
        if (threadsChanged) {
            updatedOutput = updatedOutput.replace(
                threadsMatch[0],
                `<narrative_threads>${threadsContent}\n  </narrative_threads>`
            );
        }
    } else {
        const newThreadsBlock =
            `  <narrative_threads>\n` +
            canonicalThreads
                .map(
                    (t) =>
                        `    <thread>\n      <thread_id>${t.id}</thread_id>\n      <name>${t.name}</name>\n      <description>${t.description}</description>\n    </thread>`
                )
                .join('\n') +
            `\n  </narrative_threads>`;

        if (updatedOutput.includes('<character_arcs>')) {
            updatedOutput = updatedOutput.replace(
                '<character_arcs>',
                `${newThreadsBlock}\n\n  <character_arcs>`
            );
        } else if (updatedOutput.includes('</global_arc>')) {
            updatedOutput = updatedOutput.replace('</global_arc>', `</global_arc>\n\n${newThreadsBlock}`);
        } else if (updatedOutput.includes('</response>')) {
            updatedOutput = updatedOutput.replace('</response>', `${newThreadsBlock}\n</response>`);
        } else {
            updatedOutput += `\n${newThreadsBlock}`;
        }
        repairs.push('Synthesized complete missing <narrative_threads> with T1, T2, T3');
    }

    const charArcsContainerMatch =
        /<character_arcs(?:\s+[^>]*)?>([\s\S]*?)<\/character_arcs>/i.exec(updatedOutput);
    let charArcsContent = charArcsContainerMatch ? charArcsContainerMatch[1] : null;

    const targetCharacters =
        cast.length > 0
            ? cast
            : [
                  {
                      name: protagonistName,
                      role: 'Protagonist',
                      core_flaw: protagFlaw,
                      core_desire: protagDesire
                  } as CastMember & { corner_role?: string }
              ];

    if (charArcsContent !== null && charArcsContainerMatch) {
        let arcsChanged = false;
        const arcEntryRegex = /<arc(?:\s+[^>]*)?>[\s\S]*?<\/arc>/gi;
        const matchedArcByCharName = new Map<string, string>();
        let arcExec: RegExpExecArray | null;
        while ((arcExec = arcEntryRegex.exec(charArcsContent)) !== null) {
            const fullArc = arcExec[0];
            const idTagMatch = /<char_id>\s*([\s\S]*?)\s*<\/char_id>/i.exec(fullArc);
            const idAttrMatch = /\bchar_id=["']([^"']+)["']/i.exec(fullArc);
            const rawArcCharId = (idTagMatch?.[1] || idAttrMatch?.[1] || '').trim();
            if (!rawArcCharId) continue;
            const resolved = findCastMember(rawArcCharId, targetCharacters);
            if (resolved?.name && !matchedArcByCharName.has(resolved.name)) {
                matchedArcByCharName.set(resolved.name, fullArc);
                if (idTagMatch && rawArcCharId.toLowerCase() !== resolved.name.toLowerCase()) {
                    const updatedArc = fullArc.replace(
                        idTagMatch[0],
                        `<char_id>${resolved.name}</char_id>`
                    );
                    charArcsContent = charArcsContent.replace(fullArc, updatedArc);
                    matchedArcByCharName.set(resolved.name, updatedArc);
                    arcsChanged = true;
                    repairs.push(
                        `character_arcs: canonicalized "${rawArcCharId}" -> "${resolved.name}"`
                    );
                }
            }
        }

        for (const charObj of targetCharacters) {
            const charName = charObj.name;
            const existingArcBlock = matchedArcByCharName.get(charName);

            if (!existingArcBlock) {
                const flaw = String(charObj.core_flaw || 'defensive emotional isolation').replace(/\.+$/, '');
                const desire = String(charObj.core_desire || 'genuine connection and moral courage').replace(/\.+$/, '');
                const cornerRole = charObj.corner_role || 'SUPPORTING';
                const syntheticArc = `\n    <arc>\n      <char_id>${charName}</char_id>\n      <corner_role>${cornerRole}</corner_role>\n      <lie_believed>Relies on their safety habit of ${flaw}.</lie_believed>\n      <truth_needed>Realizes that ${desire} requires moving beyond this defense.</truth_needed>\n      <arc_catalyst>The catalytic disruption and escalating demands of the central crisis.</arc_catalyst>\n      <arc_description>${charName} confronts their comfort zone, undergoing an essential transformation as the conflict escalates.</arc_description>\n      <web_pressure>Acts as the ${cornerRole.replace(/_/g, ' ')} reflecting the core dilemma against the other cast members.</web_pressure>\n    </arc>`;
                charArcsContent += syntheticArc;
                arcsChanged = true;
                repairs.push(`character_arcs: synthesized missing arc for character "${charName}"`);
            } else {
                let arcBlock = existingArcBlock;
                let subChanged = false;
                const requiredSubfields = [
                    {
                        tag: 'lie_believed',
                        synth: `Believes their safety depends on ${String(charObj.core_flaw || 'maintaining defensive control').replace(/\.+$/, '')}.`
                    },
                    {
                        tag: 'truth_needed',
                        synth: `Must recognize that ${String(charObj.core_desire || 'true fulfillment').replace(/\.+$/, '')} requires vulnerability.`
                    },
                    {
                        tag: 'arc_catalyst',
                        synth: 'The catalytic crisis forcing an irreversible choice.'
                    },
                    {
                        tag: 'arc_description',
                        synth: 'A profound shift from defensive rationalization to active, authentic agency.'
                    }
                ];
                for (const sub of requiredSubfields) {
                    const subRegex = new RegExp(
                        `<${sub.tag}(?:\\s+[^>]*)?>([\\s\\S]*?)<\\/${sub.tag}>`,
                        'i'
                    );
                    const sMatch = subRegex.exec(arcBlock);
                    if (!sMatch || !sMatch[1].trim()) {
                        if (sMatch && !sMatch[1].trim()) {
                            arcBlock = arcBlock.replace(sMatch[0], `<${sub.tag}>${sub.synth}</${sub.tag}>`);
                        } else {
                            arcBlock = arcBlock.replace(
                                '</arc>',
                                `  <${sub.tag}>${sub.synth}</${sub.tag}>\n    </arc>`
                            );
                        }
                        subChanged = true;
                        repairs.push(`character_arcs (${charName}): repaired missing/empty <${sub.tag}>`);
                    }
                }
                if (subChanged) {
                    charArcsContent = charArcsContent.replace(existingArcBlock, arcBlock);
                    arcsChanged = true;
                }
            }
        }
        if (arcsChanged) {
            updatedOutput = updatedOutput.replace(
                charArcsContainerMatch[0],
                `<character_arcs>${charArcsContent}\n  </character_arcs>`
            );
        }
    } else {
        const newArcsBlock =
            `  <character_arcs>\n` +
            targetCharacters
                .map((c) => {
                    const flaw = c.core_flaw || 'defensive emotional isolation';
                    const desire = c.core_desire || 'authentic purpose and moral connection';
                    const cornerRole = c.corner_role || 'SUPPORTING';
                    return `    <arc>\n      <char_id>${c.name}</char_id>\n      <corner_role>${cornerRole}</corner_role>\n      <lie_believed>Relies on their safety habit of ${flaw}.</lie_believed>\n      <truth_needed>Realizes that ${desire} requires moving beyond this defense.</truth_needed>\n      <arc_catalyst>The catalytic disruption and escalating demands of the central crisis.</arc_catalyst>\n      <arc_description>${c.name} confronts their comfort zone, undergoing an essential transformation as the conflict escalates.</arc_description>\n      <web_pressure>Acts as the ${cornerRole.replace(/_/g, ' ')} reflecting the core dilemma against the other cast members.</web_pressure>\n    </arc>`;
                })
                .join('\n') +
            `\n  </character_arcs>`;
        if (updatedOutput.includes('</response>')) {
            updatedOutput = updatedOutput.replace('</response>', `${newArcsBlock}\n</response>`);
        } else {
            updatedOutput += `\n${newArcsBlock}`;
        }
        repairs.push(
            `Synthesized complete missing <character_arcs> for ${targetCharacters.length} cast members`
        );
    }

    return {
        rawOutput: updatedOutput,
        repaired: repairs.length > 0,
        repairs
    };
}
