/**
 * @module domain/validation/sequenceCompletenessNormalizer
 * Output completeness normalizer for Sequence Agent XML tags and legacy fallback repair.
 */

import { escapeRegExp, extractTag, extractTagList } from '@/utils';
import {
    formCraftSlot,
    formOf,
    formSequenceCount,
    parseSequencesXML,
    sequenceBatchOf
} from '@/domain/story';
import type { CompletenessContext, CompletenessReport } from './actCompletenessNormalizer';

/**
 * Heals unclosed XML wrapper tags in truncated Sequence Agent output WITHOUT fabricating
 * missing placeholder sequences, so true truncation or omissions are caught by validation.
 */
export function normalizeSequenceOutputFormatting(rawOutput: unknown): CompletenessReport {
    if (!rawOutput || typeof rawOutput !== 'string') {
        return { rawOutput: String(rawOutput || ''), repaired: false, repairs: [] };
    }

    let updatedOutput = rawOutput.trim();
    const repairs: string[] = [];

    const healUnclosed = (tag: string, indent = '      ') => {
        const opens = (updatedOutput.match(new RegExp(`<${tag}(?:\\s+[^>]*)?>`, 'gi')) || []).length;
        const closes = (updatedOutput.match(new RegExp(`</${tag}>`, 'gi')) || []).length;
        if (opens > closes) {
            updatedOutput = `${updatedOutput.trim()}\n${indent}</${tag}>`;
            repairs.push(`Healed unclosed <${tag}> tag`);
        }
    };

    healUnclosed('description', '      ');
    healUnclosed('thread_storylines', '      ');
    healUnclosed('setups_and_payoffs', '      ');
    healUnclosed('relationship_shifts', '      ');
    healUnclosed('canonical_locations', '      ');
    healUnclosed('characters_in_focus', '      ');
    healUnclosed('sequence', '    ');

    if (/<sequence(?:\s+[^>]*)?>/i.test(updatedOutput) && !/<sequences(?:\s+[^>]*)?>/i.test(updatedOutput)) {
        updatedOutput = `<sequences>\n${updatedOutput}\n</sequences>`;
        repairs.push('Wrapped sequence blocks in <sequences>');
    } else if (/<sequences(?:\s+[^>]*)?>/i.test(updatedOutput) && !/<\/sequences>/i.test(updatedOutput)) {
        updatedOutput = `${updatedOutput.trim()}\n  </sequences>`;
        repairs.push('Added missing </sequences> closing tag');
    }

    if (/<sequences(?:\s+[^>]*)?>/i.test(updatedOutput) && !/<response(?:\s+[^>]*)?>/i.test(updatedOutput)) {
        updatedOutput = `<response>\n${updatedOutput}\n</response>`;
        repairs.push('Wrapped sequences in <response> root tag');
    } else if (/<response(?:\s+[^>]*)?>/i.test(updatedOutput) && !/<\/response>/i.test(updatedOutput)) {
        updatedOutput = `${updatedOutput.trim()}\n</response>`;
        repairs.push('Added missing </response> closing tag');
    }

    return {
        rawOutput: updatedOutput,
        repaired: repairs.length > 0,
        repairs
    };
}

/** Heals truncated sequence XML tags, guarantees every sequence of the form exists, and backfills required headings. */
export function ensureSequenceOutputCompleteness(
    rawOutput: unknown,
    storyContext: CompletenessContext = {}
): CompletenessReport {
    if (!rawOutput || typeof rawOutput !== 'string') {
        return { rawOutput: String(rawOutput || ''), repaired: false, repairs: [] };
    }

    let updatedOutput = rawOutput.trim();
    const repairs: string[] = [];
    const form = formOf(storyContext);
    // One batch of a long form: only its own sequences are expected, parsed and filled in.
    const batch = sequenceBatchOf(storyContext);
    const firstNumber = batch?.from ?? 1;

    const descOpens = (updatedOutput.match(/<description(?:\s+[^>]*)?>/gi) || []).length;
    const descCloses = (updatedOutput.match(/<\/description>/gi) || []).length;
    if (descOpens > descCloses) {
        const lastDescIdx = updatedOutput.lastIndexOf('<description');
        if (lastDescIdx !== -1) {
            const afterDesc = updatedOutput.slice(lastDescIdx);
            if (!afterDesc.includes('</description>')) {
                updatedOutput = updatedOutput.trim() + '\n        </description>';
                repairs.push('Healed cut-off <description> tag');
            }
        }
    }

    const tsOpens = (updatedOutput.match(/<thread_storylines(?:\s+[^>]*)?>/gi) || []).length;
    const tsCloses = (updatedOutput.match(/<\/thread_storylines>/gi) || []).length;
    if (tsOpens > tsCloses) {
        updatedOutput = updatedOutput.trim() + '\n      </thread_storylines>';
        repairs.push('Healed cut-off <thread_storylines> tag');
    }

    const seqOpens = (updatedOutput.match(/<sequence(?:\s+[^>]*)?>/gi) || []).length;
    const seqCloses = (updatedOutput.match(/<\/sequence>/gi) || []).length;
    if (seqOpens > seqCloses) {
        const lastSeqIdx = updatedOutput.lastIndexOf('<sequence');
        const lastSeqSlice = updatedOutput.slice(lastSeqIdx);
        if (!lastSeqSlice.includes('<sequence_climax>')) {
            updatedOutput +=
                "\n        <sequence_climax>The decisive shift resolving this sequence's dramatic question.</sequence_climax>";
        }
        if (!lastSeqSlice.includes('<ending_hook>')) {
            updatedOutput +=
                '\n        <ending_hook>Events compel the characters into the next dramatic chapter.</ending_hook>';
        }
        if (!lastSeqSlice.includes('<next_sequence_boundary_guard>')) {
            updatedOutput +=
                '\n        <next_sequence_boundary_guard>Reserve subsequent sequence events, locations, and new character introductions for the next sequence.</next_sequence_boundary_guard>';
        }
        updatedOutput = updatedOutput.trim() + '\n    </sequence>';
        repairs.push('Healed cut-off <sequence> block');
    }

    if (/<sequence(?:\s+[^>]*)?>/i.test(updatedOutput) && !/<sequences(?:\s+[^>]*)?>/i.test(updatedOutput)) {
        updatedOutput = `<sequences>\n${updatedOutput}\n</sequences>`;
        repairs.push('Wrapped sequence blocks in <sequences>');
    } else if (!/<sequences(?:\s+[^>]*)?>/i.test(updatedOutput)) {
        updatedOutput = `<sequences>\n</sequences>`;
    } else if (!/<\/sequences>/i.test(updatedOutput)) {
        updatedOutput = updatedOutput.trim() + '\n</sequences>';
        repairs.push('Added missing </sequences> closing tag');
    }

    if (!/<response(?:\s+[^>]*)?>/i.test(updatedOutput)) {
        updatedOutput = `<response>\n${updatedOutput}\n</response>`;
        repairs.push('Wrapped sequences in <response> root tag');
    } else if (!/<\/response>/i.test(updatedOutput)) {
        updatedOutput = updatedOutput.trim() + '\n</response>';
        repairs.push('Added missing </response> closing tag');
    }

    const existingNumbers = new Set<number>();
    try {
        const parsed = parseSequencesXML(updatedOutput, form, batch) || [];
        parsed.forEach((s) => {
            const num = parseInt(String(s.number), 10);
            if (!isNaN(num)) existingNumbers.add(num);
        });
    } catch {
        // Fallback to raw <sequence> tag scan below
    }
    if (existingNumbers.size === 0) {
        const seqBlocks = extractTagList(updatedOutput, 'sequence') || [];
        seqBlocks.forEach((block, idx) => {
            const rawNum = extractTag(block, 'number');
            const num = parseInt(rawNum, 10) || firstNumber + idx;
            if (!isNaN(num)) existingNumbers.add(num);
        });
    }

    const theme =
        storyContext.core_thematic_argument ||
        'intimacy and truth demand vulnerability over defensive validation';
    const leadChar =
        storyContext.cast && storyContext.cast[0] ? storyContext.cast[0].name : 'the protagonist';
    const castNames =
        storyContext.cast && storyContext.cast.length > 0
            ? storyContext.cast.map((c) => c.name)
            : [leadChar];
    const secondaryChars = castNames.filter((n) => n !== leadChar);
    const loveInterestOrFoil = secondaryChars[0] || 'supporting cast';
    const threads =
        Array.isArray(storyContext.threads) && storyContext.threads.length > 0
            ? storyContext.threads
            : [
                  { id: 'T1', name: 'Main Plot Thread (A-Story)' },
                  { id: 'T2', name: 'Relationship Mirror (B-Story)' },
                  { id: 'T3', name: 'Internal Arc (C-Story)' }
              ];
    const threadIds = threads.map((t) => t.id);

    /** One fallback per craft slot. A sequence of the form takes the one for its slot. */
    const slotBlueprints = [
        {
            number: 1,
            act: 1,
            fn: 'Status Quo & Setup',
            title: 'Status Quo & Initial Disturbance',
            question: `Will ${leadChar} maintain their established defenses and routines, or will the opening disruption reveal the cracks in their world?`,
            objective: `Establish ${leadChar}'s baseline reality, core flaw, and the initial catalyst that shatters equilibrium.`,
            thematicFunc: `Establishes Todorov equilibrium and introduces the central thematic tension: "${theme}". Explores ${leadChar}'s initial lie before the disruptive inciting event.`,
            dramaticArc: `Opens in atmospheric normal world, introduces the principal cast, and delivers the initial disturbance that challenges the status quo.`,
            threadProg: `Establishes active narrative threads (${threadIds.join(', ')}), mapping initial stakes and underlying frictions.`,
            charJourney: `${leadChar} clings to their defensive self-deception, while ${loveInterestOrFoil} and the ensemble enter the orbit.`,
            constraints: `Avoid informational dumps; ensure the ordinary world is revealed dynamically through active conflict.`
        },
        {
            number: 2,
            act: 1,
            fn: 'Inciting Incident & Lock-In',
            title: 'The Lock-In & Crossing the Threshold',
            question: `Will ${leadChar} resist the escalating challenge, or will circumstance force irreversible commitment?`,
            objective: `Propel ${leadChar} across the threshold of no return, locking them into the primary arena of conflict.`,
            thematicFunc: `Tests ${leadChar}'s refusal of the call against mounting pressure, establishing the point of no return for "${theme}".`,
            dramaticArc: `Escalates pressure from the inciting incident, culminating in an irreversible choice that forces the Act I break.`,
            threadProg: `T1 accelerates into motion; T2 initiates personal connection; T3 internal defenses begin to strain.`,
            charJourney: `${leadChar} takes the decisive step into unfamiliar territory, believing they can maintain control while walking into deeper entanglement.`,
            constraints: `Ensure the lock-in is causally earned; ${leadChar} must actively cross the threshold rather than being passively pushed.`
        },
        {
            number: 3,
            act: 2,
            fn: 'First Obstacles & New World',
            title: 'The New World & Initial Tests',
            question: `Will ${leadChar}'s old strategies hold up against the unfamiliar rules and obstacles of the new environment?`,
            objective: `Test the protagonist's tactics in heightened territory; reveal the complexity of the opposing forces.`,
            thematicFunc: `Contrasts ${leadChar}'s habitual coping mechanisms with the realities of the new world, highlighting the inadequacy of their defensive lie.`,
            dramaticArc: `Rising action with episodic trials; initial small victories lure characters deeper before unforeseen complications arise.`,
            threadProg: `All active threads (${threadIds.join(', ')}) branch into new complications as relationship dynamics deepen.`,
            charJourney: `${leadChar} attempts to play by their old playbook, but ${loveInterestOrFoil}'s genuine presence introduces unexpected friction.`,
            constraints: `Guard against repetitive episodic encounters; each obstacle must reveal new facets of character and raise stakes.`
        },
        {
            number: 4,
            act: 2,
            fn: 'Escalation & Midpoint Reversal',
            title: 'Escalation & The Midpoint Shift',
            question: `Will the emergence of hidden stakes and revelations shatter ${leadChar}'s illusions and pivot the conflict?`,
            objective: `Deliver the major Midpoint shift (revelation or reversal), converting reactive struggle into proactive engagement.`,
            thematicFunc: `The thematic midpoint: the core lie is forcefully confronted, proving that "${theme}" cannot be avoided without catastrophe.`,
            dramaticArc: `Tension accelerates toward a major collision where a hidden truth or betrayal alters the trajectory of the entire story.`,
            threadProg: `Threads T1 and T2 collide at a high-friction knot, compounding external stakes with deep interpersonal intimacy or vulnerability.`,
            charJourney: `${leadChar} experiences an acute moment of genuine connection or stark revelation, stripping away casual denial.`,
            constraints: `The Midpoint must represent a true point of no return that fundamentally transforms the nature of the stakes.`
        },
        {
            number: 5,
            act: 2,
            fn: 'Midpoint Fallout & Counter-Tactics',
            title: 'The Fallout & Aggressive Counter-Moves',
            question: `How will the characters navigate the dangerous ripple effects of the Midpoint revelation as adversaries adapt?`,
            objective: `Navigate the immediate aftermath of the Midpoint reversal; establish proactive counter-strategies.`,
            thematicFunc: `Explores the consequences of temporary clarity; characters attempt to take offensive control while grappling with deeper vulnerability.`,
            dramaticArc: `Urgent, fast-paced maneuvering as new plans are initiated under mounting time pressure and tightened scrutiny.`,
            threadProg: `Subplot threads intensify; secondary characters exert opposing pressures, threatening to collapse fragile alliances.`,
            charJourney: `${leadChar} oscillates between courageous vulnerability and retreat into old defenses under renewed external pressure.`,
            constraints: `Ensure counter-tactics feel organic and proactive rather than purely reactionary delays.`
        },
        {
            number: 6,
            act: 2,
            fn: 'Tightening Net & Dark Night',
            title: 'The Tightening Net & Dark Night of the Soul',
            question: `When the plan collapses and defenses shatter, will ${leadChar} surrender to despair or discover the truth needed to survive?`,
            objective: `Bring the protagonist to the lowest emotional and tactical ebb; force the ultimate reckoning with the core lie.`,
            thematicFunc: `The ultimate crucible: the protagonist's lie completely fails, leaving them with no choice but to face "${theme}" directly.`,
            dramaticArc: `A sequence of tightening pressure, mounting traps, and catastrophic collapse, culminating in the apparent defeat before the Act III break.`,
            threadProg: `All threads appear broken or compromised; secrets emerge and consequences demand immediate, painful reckoning.`,
            charJourney: `${leadChar} hits rock bottom, shedding the protective armor of their flaw and finding the conviction to embrace the truth.`,
            constraints: `The despair must be grounded in genuine emotional and situational loss, making the eventual resurgence feel earned.`
        },
        {
            number: 7,
            act: 3,
            fn: 'Climax & Decisive Confrontation',
            title: 'The Decisive Confrontation',
            question: `Will ${leadChar} and their allies triumph in the final clash by acting upon the hard-won truth?`,
            objective: `Execute the ultimate climactic confrontation, pitting the synthesized truth directly against the core antagonistic force.`,
            thematicFunc: `The thematic proof: victory or resolution is achieved exclusively because the characters embrace "${theme}".`,
            dramaticArc: `Maximum tension and kinetic momentum; decisive confrontations across all major narrative and interpersonal fronts.`,
            threadProg: `Threads converge decisively; A-story external stakes and B-story relationship truths resolve in lockstep.`,
            charJourney: `${leadChar} acts with full authenticity and moral courage, permanently transcending their starting flaw.`,
            constraints: `Ensure the climax is resolved through character agency and thematic truth, not external coincidences.`
        },
        {
            number: 8,
            act: 3,
            fn: 'Resolution & New Equilibrium',
            title: 'The New Equilibrium & Transformed Reality',
            question: `How will the characters inhabit the transformed reality forged by the crucible of their journey?`,
            objective: `Establish the resonant new equilibrium, thematic crystallization, and final emotional denouement.`,
            thematicFunc: `Crystallizes the transformed value state: "${theme}" is embodied in the irreversible new reality of the characters' lives.`,
            dramaticArc: `Pacing decelerates into reflective, resonant emotional beats, tying off lingering threads and sealing the character arcs.`,
            threadProg: `Final thread status: all narrative threads reach conclusive resolution or meaningful transformed states.`,
            charJourney: `${leadChar} stands in full self-possession, connected to others and the world with hard-earned wisdom.`,
            constraints: `Avoid rushed wrap-ups; allow the emotional impact and thematic resonance of the resolution to breathe.`
        }
    ];

    const sequenceBlueprints = form.acts.flatMap((act) =>
        act.sequences.map((seq) => ({
            ...slotBlueprints[formCraftSlot(form, seq.number) - 1],
            number: seq.number,
            act: act.number,
            fn: seq.function,
            title: seq.title
        }))
    );
    const sequenceCount = formSequenceCount(form);

    const requiredHeadings = [
        'THEMATIC & STRUCTURAL FUNCTION',
        'DRAMATIC ARC & PACING CURVES',
        'THREAD PROGRESSION & CONVERGENCE',
        'CHARACTER & PSYCHOLOGICAL JOURNEY',
        'ANTICIPATED ISSUES & CRITICAL CONSTRAINTS'
    ] as const;

    const formatSeqBlock = (bp: (typeof sequenceBlueprints)[number]): string => {
        const charFocus = castNames.slice(0, 3).map((c) => `        <character>${c}</character>`).join('\n');
        const threadAdv = threadIds.map((t) => `        <thread>${t}</thread>`).join('\n');
        const threadStorylines = threads
            .map(
                (t) => `        <thread_storyline>
          <thread_id>${t.id}</thread_id>
          <storyline_advancement>${t.name} advances through ${bp.title.toLowerCase()}, raising stakes and testing loyalties.</storyline_advancement>
          <weaving_interaction>Intersects with ${leadChar}'s emotional journey and core thematic pressures.</weaving_interaction>
        </thread_storyline>`
            )
            .join('\n');

        return `    <sequence>
      <number>${bp.number}</number>
      <parent_act>${bp.act}</parent_act>
      <title>${bp.title}</title>
      <sequence_function>${bp.fn}</sequence_function>
      <dramatic_question>${bp.question}</dramatic_question>
      <starting_state>${bp.number === 1 ? `Opens in the established status quo world with ${leadChar} at baseline.` : `Continues directly from Sequence ${bp.number - 1}'s ending hook, matching its terminal location and cast state.`}</starting_state>
      <description>
        - **THEMATIC & STRUCTURAL FUNCTION:** ${bp.thematicFunc}
        - **DRAMATIC ARC & PACING CURVES:** ${bp.dramaticArc}
        - **THREAD PROGRESSION & CONVERGENCE:** ${bp.threadProg}
        - **CHARACTER & PSYCHOLOGICAL JOURNEY:** ${bp.charJourney}
        - **ANTICIPATED ISSUES & CRITICAL CONSTRAINTS:** ${bp.constraints}
      </description>
      <sequence_objective>${bp.objective}</sequence_objective>
      <threads_advanced>
${threadAdv}
      </threads_advanced>
      <thread_storylines>
${threadStorylines}
      </thread_storylines>
      <characters_in_focus>
${charFocus}
      </characters_in_focus>
      <sequence_climax>Moments before the sequence closes, the central tension reaches a temporary inflection point, answering the dramatic question and setting the next stage.</sequence_climax>
      <ending_hook>An unexpected turn or pressing demand propels the characters directly into the following sequence.</ending_hook>
      <next_sequence_boundary_guard>${bp.number < sequenceCount ? `Deliver characters to the threshold of Sequence ${bp.number + 1} without preempting Sequence ${bp.number + 1}'s core events or new character introductions.` : `Final sequence of the novel; resolve all active narrative threads.`}</next_sequence_boundary_guard>
    </sequence>`;
    };

    for (let i = firstNumber; i <= (batch?.to ?? sequenceCount); i++) {
        if (!existingNumbers.has(i)) {
            const bp = sequenceBlueprints[i - 1];
            const seqXml = formatSeqBlock(bp);
            updatedOutput = updatedOutput.replace(/<\/sequences>/i, `${seqXml}\n  </sequences>`);
            repairs.push(`Sequence ${i}: Auto-synthesized missing sequence for Act ${bp.act} (${bp.fn})`);
        }
    }

    const seqTagRegex = /<sequence(?:\s+[^>]*)?>([\s\S]*?)<\/sequence>/gi;
    let match: RegExpExecArray | null;
    while ((match = seqTagRegex.exec(updatedOutput)) !== null) {
        const fullSeqTag = match[0];
        const seqInner = match[1];
        const num = parseInt(extractTag(seqInner, 'number'), 10) || 1;
        const bp = sequenceBlueprints[(num - 1) % sequenceCount] || sequenceBlueprints[0];

        const descMatch = /<description(?:\s+[^>]*)?>([\s\S]*?)<\/description>/i.exec(seqInner);
        if (descMatch) {
            let descText = descMatch[1];
            let descModified = false;
            for (const reqH of requiredHeadings) {
                const hRegex = new RegExp(
                    `\\*\\*${escapeRegExp(reqH).replace('&', '(?:&amp;|&)')}:\\*\\*`,
                    'i'
                );
                if (!hRegex.test(descText)) {
                    let synthText: string;
                    if (reqH === 'THEMATIC & STRUCTURAL FUNCTION') synthText = bp.thematicFunc;
                    else if (reqH === 'DRAMATIC ARC & PACING CURVES') synthText = bp.dramaticArc;
                    else if (reqH === 'THREAD PROGRESSION & CONVERGENCE') synthText = bp.threadProg;
                    else if (reqH === 'CHARACTER & PSYCHOLOGICAL JOURNEY') synthText = bp.charJourney;
                    else synthText = bp.constraints;
                    descText = descText.trim() + `\n        - **${reqH}:** ${synthText}`;
                    descModified = true;
                    repairs.push(`Sequence ${num}: Added missing description heading [${reqH}]`);
                }
            }
            if (descModified) {
                const newSeqInner = seqInner.replace(
                    descMatch[0],
                    `<description>\n${descText}\n      </description>`
                );
                updatedOutput = updatedOutput.replace(
                    fullSeqTag,
                    `<sequence>\n${newSeqInner.trim()}\n    </sequence>`
                );
            }
        }
    }

    return {
        rawOutput: updatedOutput,
        repaired: repairs.length > 0,
        repairs
    };
}
