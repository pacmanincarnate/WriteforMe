/**
 * @module config/narrativeStructurePrompts
 * Macro act functions (NARRATIVE_ACTS) and sequence craft elevation (NARRATIVE_SEQUENCES)
 * specifications, routing of a sequence to its act function, and the XML block for the scene
 * in hand. The guides for a whole story form are in `src/domain/story/formPrompt.ts`.
 */

export type NarrativeActId = 'ACT_1' | 'ACT_2A' | 'ACT_2B' | 'ACT_3';

export type NarrativeSequenceId =
    | 'SEQUENCE_1'
    | 'SEQUENCE_2'
    | 'SEQUENCE_3'
    | 'SEQUENCE_4'
    | 'SEQUENCE_5'
    | 'SEQUENCE_6'
    | 'SEQUENCE_7'
    | 'SEQUENCE_8';

export interface NarrativeActDefinition {
    id: NarrativeActId;
    actNumber: 1 | 2 | 3;
    title: string;
    sequenceScope: string;
    primaryJob: string;
    pacingStakesRule: string;
    context: string;
    prompt: string;
}

export interface NarrativeSequenceDefinition {
    id: NarrativeSequenceId;
    sequenceNumber: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
    parentActId: NarrativeActId;
    title: string;
    aiPitfallAddressed: string;
    keyCraftElevation: string;
    context: string;
    prompt: string;
}

export const NARRATIVE_ACTS: Record<NarrativeActId, NarrativeActDefinition> = {
    ACT_1: {
        id: 'ACT_1',
        actNumber: 1,
        title: 'Setup, World Grounding & Commitment',
        sequenceScope: 'Sequences 1–2',
        primaryJob: 'Setup, world grounding, character investment, and disruption into commitment.',
        pacingStakesRule:
            'Keep larger mysteries open; establish lived-in setting reality and native tone before shifting the ground.',
        context:
            "Establish the protagonist's normal world, core desire, and default habit; actively build out the lived-in texture of the setting, plant early seeds, and disrupt the status quo until they make a one-way commitment.",
        prompt:
            "Ground this scene in the lived-in texture and forward pull of Act 1: inviting the reader into a believable, tactile reality while letting early sparks of curiosity, attraction, friction, or unanswered questions hint at the larger story ahead. Prioritize verisimilitude and lived-in world expansion—actively paint and flesh out where and when this story lives by weaving in concrete, era- or world-authentic background details (such as everyday tools, local customs, workplace rhythms, ambient sounds, or social norms that stay faithful to your established canon) so the story immediately feels rooted in a real place rather than floating in a blank room. Build character investment and foreshadowing by showing who the POV character is through their daily competence, loyalties, humor, and blind spots so the reader cares deeply before the main adventure or complication takes hold. Use controlled exposition and thematic seeding: introduce key relationships, rules, and recurring motifs lightly as organic parts of the scene, keeping the central mysteries and larger arc open and unfolding rather than answered all at once. Let every disruption feel consequential enough to pull the character off their routine while preserving the full range of the story's native tone and stakes."
    },
    ACT_2A: {
        id: 'ACT_2A',
        actNumber: 2,
        title: 'Exploration, Complication & Rising Momentum',
        sequenceScope: 'Sequences 3–4',
        primaryJob: 'Exploration, promise of the premise, widening cast, and rising momentum.',
        pacingStakesRule:
            'Deliver genre pleasures while every discovery or win opens a fresh wrinkle or deeper layer leading toward the Midpoint.',
        context:
            'Deliver the promise of the premise as the protagonist explores this new reality, deepens alliances, and hits escalating discoveries and complications leading toward the midpoint.',
        prompt:
            "Steer this scene with the expansive, inquisitive energy of early Act 2: the protagonist is exploring unfamiliar territory, learning the rules of the new situation, and testing ideas against obstacles and counterparts that keep proving richer and trickier than expected. Lean on promise of the premise and rising momentum—let each scene deliver the core pleasures, wonder, chemistry, relationships, and world dynamics the reader came for, while ensuring that every small win or discovery introduces a fresh wrinkle, deeper question, or consequential trade-off (for instance, solving an immediate puzzle only to uncover how much wider the real world or challenge is). Deepen secondary relationships and subplots naturally so the cast and stakes widen, keeping enough of the protagonist's opening assumptions intact that the coming Midpoint shift genuinely reframes the story."
    },
    ACT_2B: {
        id: 'ACT_2B',
        actNumber: 2,
        title: 'Proactive Push, Compounding Stakes & Turning Test',
        sequenceScope: 'Sequences 5–6',
        primaryJob: 'Proactive push, converging threads, and real consequences in the genre’s native currency.',
        pacingStakesRule:
            'Converge existing threads and test old assumptions; express pressure strictly in the story’s native genre tone.',
        context:
            'Shift the protagonist from reacting to driving events as earlier choices compound and easy shortcuts stop working.',
        prompt:
            'Move into the focused, proactive momentum of late Act 2: the exploratory phase is over, and every choice now carries clear, compounding consequences in the novel’s native genre currency. Center the scene on active commitment and converging threads—the POV character pushes toward their goal with clearer eyes while competing loyalties, old habits, or rising complications close off easy shortcuts (such as a clever workaround backfiring, a relationship requiring honesty, or a deadline arriving). Let earlier planted threads converge cleanly rather than introducing unrelated subplots, matching emotional intensity strictly to the story’s genre and tone.'
    },
    ACT_3: {
        id: 'ACT_3',
        actNumber: 3,
        title: 'Convergence, Decisive Choice & Resonant Aftermath',
        sequenceScope: 'Sequences 7–8',
        primaryJob: 'Convergence, decisive commitment, transformation proof, and resonant aftermath.',
        pacingStakesRule:
            'Pay off planted threads through action; echo the opening to show genuine change in the story’s own tone.',
        context:
            "Converge established threads into decisive action, prove the protagonist's growth through choice, and close with a resonant echo of the beginning.",
        prompt:
            "Bring the novel's threads into sharp, rewarding focus: Act 3 is about payoff, decisive choice, and earned change. Drive the scene through thematic convergence—pulling established relationships, earlier setups, and the protagonist's core inner shift directly into the foreground so every beat resolves or transforms threads the reader has already invested in. Prove the character's growth through concrete action (showing them make a choice or take a stand they could not have managed in Act 1) rather than speeches. As the story settles into its closing beats, weave in a structural echo—revisiting a familiar image, setting, or dynamic from the opening chapters—so the reader feels in one glance how genuinely the character and their world have shifted, calibrated cleanly to the book's genre."
    }
};

export const NARRATIVE_SEQUENCES: Record<NarrativeSequenceId, NarrativeSequenceDefinition> = {
    SEQUENCE_1: {
        id: 'SEQUENCE_1',
        sequenceNumber: 1,
        parentActId: 'ACT_1',
        title: 'Status Quo & Inciting Disruption',
        aiPitfallAddressed:
            'Rushing status quo in two lines OR padding it with static, solitary routine scenes where nothing happens.',
        keyCraftElevation:
            'Active setup mini-arc, live relationships, hairline crack, grounded foreshadowing, oblique disruption.',
        context:
            'Build the opening stretch as an active, self-contained setup mini-arc—introducing the world, living relationships (including supporting cast), a subtle hairline crack, and organic foreshadowing of coming complications—before the inciting disruption intrudes.',
        prompt:
            'Build the ordinary world as an active, rewarding setup mini-arc with real momentum before the main disruption breaks loose. Open with an in-motion status quo built around a concrete, small-scale everyday pursuit that carries its own beginning, interpersonal friction, character-revealing choices, and tangible outcome (such as seeing someone off, navigating a workplace snag, settling a domestic obligation, or handling a tense social exchange) so the reader experiences the protagonist’s life through live interaction rather than solitary brooding or static routines. Ground this baseline in two lived-in pillars—daily competence and active relationships (drawing freely on supporting cast when main co-leads arrive later)—paired with a visible hairline crack (an unaddressed tension, constraint, or private longing) and ordinary planted details that organically foreshadow or enable the coming complication. Stay immersed in this opening mini-arc through every beat leading up to the catalyst; when the outline calls for the turning point, let the disruption intrude sideways out of those grounded setups so the reader feels a real, inhabited life tilt off its axis.'
    },
    SEQUENCE_2: {
        id: 'SEQUENCE_2',
        sequenceNumber: 2,
        parentActId: 'ACT_1',
        title: 'Predicament, Resistance & Lock-In',
        aiPitfallAddressed: 'Instant compliance or passive, repetitive hesitation.',
        keyCraftElevation:
            'Active engagement (trying familiar fixes), narrowing easy detours, earned one-way lock-in choice.',
        context:
            "Turn reluctance into active, intelligent attempts to handle the shift on familiar terms until the protagonist's own efforts deepen their involvement and lead to an earned one-way choice.",
        prompt:
            'Hold these scenes in the lively, human friction of someone actively trying to handle a major shift on their own familiar terms. Drive the middle of this sequence through active response—have the POV character take concrete, sensible, character-authentic steps to manage the disruption or keep their routine intact (for example, calling in a favor, testing a clever workaround, setting a boundary, or investigating an odd lead), letting those very steps show how compelling or unavoidable the larger story is. Narrow easy detours across each beat so staying put becomes less viable while clarifying what can be won, lost, or discovered. Build toward an earned lock-in: frame the Act 1 turning point as an active, character-revealing choice calibrated to the genre so stepping across the threshold feels chosen, consequential, and one-way.'
    },
    SEQUENCE_3: {
        id: 'SEQUENCE_3',
        sequenceNumber: 3,
        parentActId: 'ACT_2A',
        title: 'First Attempt & Early Friction',
        aiPitfallAddressed: 'Episodic "and then..." drift; instant effortless harmony; zero resistance.',
        keyCraftElevation: 'Tight causal chaining, independent ally motives, partial breakthrough revealing deeper rules.',
        context:
            "Chain scenes through tight cause-and-effect as the protagonist's smart first approach wins genuine traction while exposing deeper rules and lively, independent partner agendas.",
        prompt:
            'Launch the protagonist onto unfamiliar ground with brisk, inquisitive energy where every scene pulls directly into the next. Link events through tight causal chaining—using "therefore" and "but" momentum so each scene\'s outcome actively triggers the next move, keeping the sequence taut and cohesive. Ground early relationships in independent ally motives: give new partners, mentors, love interests, or counterparts their own distinct goals, curiosities, or guarded boundaries (helping for a different reason, teasing an assumption, or testing the protagonist\'s approach) so rapport and trust feel genuinely earned. Steer the sequence toward a partial breakthrough and revealing complication: let the protagonist\'s first smart strategy score real progress, discovery, or connection while uncovering the deeper rule or complication governing this new territory.'
    },
    SEQUENCE_4: {
        id: 'SEQUENCE_4',
        sequenceNumber: 4,
        parentActId: 'ACT_2A',
        title: 'Escalating Tests & Midpoint Shift',
        aiPitfallAddressed: 'Saggy-middle repetition; out-of-nowhere or speechified Midpoint.',
        keyCraftElevation:
            'B-story entanglement, earned contrast before turn, retroactive recontextualization.',
        context:
            'Entangle personal bonds with external stakes, let a beat of genuine warmth or momentum breathe, and pivot on a Midpoint discovery, commitment, or reversal that retroactively re-illuminates earlier details.',
        prompt:
            "Build a rising current of personal investment and active stakes that converges on a perspective-altering hinge. Weave B-story entanglement directly into the external plot so the protagonist's closest relationship or inner desire begins pulling against—or reshaping—what they thought they wanted to achieve. Carve out earned contrast right before the turn: allow a genuine beat of warmth, wonder, humor, or apparent progress to breathe so the coming shift lands with sharp dramatic contrast—whether an exhilarating breakthrough, deepening bond, unexpected discovery, or sudden reversal matched to the genre. Anchor the Midpoint in retroactive recontextualization—design the turn so it suddenly re-illuminates a seemingly small detail, habit, or promise from earlier chapters, reframing the entire story in a single stroke and transforming how the protagonist sees the road ahead."
    },
    SEQUENCE_5: {
        id: 'SEQUENCE_5',
        sequenceNumber: 5,
        parentActId: 'ACT_2B',
        title: 'Proactive Push & Adaptive Counter-Response',
        aiPitfallAddressed: 'One-note loudness; cartoonish opposition; forgetting internal flaw.',
        keyCraftElevation:
            'Adaptive counter-response and mixed wins (tactical progress carrying a relational or personal trade-off).',
        context:
            'Pit a sharper, proactive protagonist against an observant counterpart or evolving circumstance, letting practical wins carry a real personal or relational trade-off.',
        prompt:
            "Build sharp, purposeful momentum where both the protagonist and the opposing pressure—whether a rival, social expectation, institution, or evolving circumstance—respond intelligently to what they can realistically see. Layer complexity with mixed wins: let the protagonist's proactive push score genuine progress that also introduces a meaningful trade-off in the story's native currency (such as winning an argument while straining a friendship, pulling off a bold bluff that raises expectations, or gaining ground by leaning too hard on an old habit). Keep tone strictly aligned with the novel's genre—witty, warm, romantic, or tense as appropriate—steering cleanly toward a consequential setback."
    },
    SEQUENCE_6: {
        id: 'SEQUENCE_6',
        sequenceNumber: 6,
        parentActId: 'ACT_2B',
        title: 'Compounding Fallout & Honest Impasse',
        aiPitfallAddressed: 'Random misery pile-on; melodramatic despair monologues.',
        keyCraftElevation:
            'Self-authored setback (old habit coming due) and grounded, specific emotional truth.',
        context:
            "Let the protagonist's own Act 1 habit help trigger the setback, conveying the low point through concrete, understated specifics matched to the genre.",
        prompt:
            "Bring earlier choices together so the setback feels earned and deeply personal. Anchor the turning point in character truth—ensure the impasse grows, at least in part, out of the protagonist's own Act 1 default habit or blind spot colliding with events. Convey the low point through concrete, proportionate specifics matched to the novel's genre rather than melodrama (a quiet misunderstanding, a missed moment, an awkward silence, a stalled plan, or a genuine loss when the genre is dark). Leave the protagonist ready to face the real truth without hiding behind their old fallback."
    },
    SEQUENCE_7: {
        id: 'SEQUENCE_7',
        sequenceNumber: 7,
        parentActId: 'ACT_3',
        title: 'Regroup, Fresh Clarity & Climax Threshold',
        aiPitfallAddressed: 'Pep-talk flaw cures; last-minute magic-bullet finale plans.',
        keyCraftElevation:
            'Earned clarity, grounded resourcefulness, and a fresh wrinkle demanding improvisation.',
        context:
            'Ground the shift in honest self-awareness, build the final push from established tools and bonds, and introduce a live wrinkle at the threshold so the climax demands improvisation.',
        prompt:
            "Turn the pause of the low point into earned, human resolve that accelerates toward the finale. Open the turn with honest clarity—let the protagonist's shift in mindset arrive as grounded self-recognition rather than an overnight personality transplant. Build the final rally through established resourcefulness, drawing strictly on relationships, skills, and setups earned in earlier chapters. Then spring a sharp threshold wrinkle right before the finale—a timing shift, unexpected arrival, or comic/dramatic complication that pushes the neat plan off-script and asks the protagonist to improvise in the moment."
    },
    SEQUENCE_8: {
        id: 'SEQUENCE_8',
        sequenceNumber: 8,
        parentActId: 'ACT_3',
        title: 'Climax & Resonant Resolution',
        aiPitfallAddressed: 'Thematic speeches; neat-bow epilogues; fortune-cookie endings.',
        keyCraftElevation:
            'Thematic proof through concrete choice, lived-in aftermath, quiet structural echo.',
        context:
            'Prove growth through a defining climactic choice in the genre’s native currency, then land in a textured, authentic aftermath that echoes Sequence 1.',
        prompt:
            "Focus the climax into a clear, decisive moment where character growth and plot resolve as one. Deliver thematic proof through concrete action—let the turning point hinge on a meaningful choice that only the changed protagonist could make (such as telling an honest truth, extending trust, stepping up openly, or letting go of a defensive habit), calibrated directly to the book's genre and tone. Once the peak resolves, ease into a lived-in aftermath that honors the real human texture of the journey—warm, joyful, wry, or bittersweet as the story calls for—and close on a quiet structural echo that mirrors Sequence 1 in a transformed light."
    }
};

const DEFAULT_ACT_BY_SEQUENCE = [1, 1, 2, 2, 2, 2, 3, 3] as const;

function parseBasicActNum(raw: unknown, seqNum: number): 1 | 2 | 3 {
    if (typeof raw === 'number' && Number.isFinite(raw)) {
        if (raw <= 1) return 1;
        if (raw >= 3) return 3;
        return 2;
    }
    if (typeof raw === 'string' && raw.trim()) {
        const clean = raw.trim().toUpperCase().replace(/^ACT\s*/i, '').trim();
        if (/^(?:III|3)\b/.test(clean)) return 3;
        if (/^(?:II|2)\b/.test(clean)) return 2;
        if (/^(?:I|1)\b/.test(clean)) return 1;
        const n = Number.parseInt(clean, 10);
        if (Number.isFinite(n)) {
            if (n <= 1) return 1;
            if (n >= 3) return 3;
            return 2;
        }
    }
    return DEFAULT_ACT_BY_SEQUENCE[seqNum - 1] ?? 3;
}

/**
 * Resolves the 4-Act Function (`ACT_1`, `ACT_2A`, `ACT_2B`, `ACT_3`) for a sequence at `seqIdx`
 * inside a 3-Act persistence schema, routing pre-Midpoint Act 2 sequences to `ACT_2A` and
 * post-Midpoint Act 2 sequences to `ACT_2B`.
 */
export function resolveNarrativeActForSequence(
    seqIdx: number,
    sequences?: ReadonlyArray<Record<string, unknown>> | null,
    fallbackSeqObj?: Record<string, unknown> | null
): NarrativeActDefinition {
    const seqList = Array.isArray(sequences) ? sequences : [];
    const seqObj = fallbackSeqObj || seqList[seqIdx] || null;
    const rawOverride = typeof seqObj?.narrative_act_id === 'string' ? seqObj.narrative_act_id.trim() : '';
    if (rawOverride && Object.prototype.hasOwnProperty.call(NARRATIVE_ACTS, rawOverride)) {
        return NARRATIVE_ACTS[rawOverride as NarrativeActId];
    }

    const seqNum = Number(seqObj?.number || seqIdx + 1 || 1);
    const parentAct = parseBasicActNum(seqObj?.parent_act, seqNum);
    if (parentAct === 1) return NARRATIVE_ACTS.ACT_1;
    if (parentAct === 3) return NARRATIVE_ACTS.ACT_3;

    if (seqList.length > 0) {
        const act2Indices: number[] = [];
        seqList.forEach((item, idx) => {
            const itemNum = Number(item?.number || idx + 1 || 1);
            if (parseBasicActNum(item?.parent_act, itemNum) === 2) {
                act2Indices.push(idx);
            }
        });
        const posInAct2 = act2Indices.indexOf(seqIdx);
        if (posInAct2 >= 0) {
            const midpointSplit = Math.ceil(act2Indices.length / 2);
            return posInAct2 < midpointSplit ? NARRATIVE_ACTS.ACT_2A : NARRATIVE_ACTS.ACT_2B;
        }
    }

    return seqNum <= 4 ? NARRATIVE_ACTS.ACT_2A : NARRATIVE_ACTS.ACT_2B;
}

/**
 * Resolves the Craft Elevation definition (`SEQUENCE_1`..`SEQUENCE_8`) for a
 * sequence at `seqIdx`, handling both stories with one sequence per craft slot and stories of any other length.
 */
export function resolveNarrativeSequenceForIndex(
    seqIdx: number,
    sequences?: ReadonlyArray<Record<string, unknown>> | null,
    fallbackSeqObj?: Record<string, unknown> | null
): NarrativeSequenceDefinition {
    const seqList = Array.isArray(sequences) ? sequences : [];
    const seqObj = fallbackSeqObj || seqList[seqIdx] || null;
    const rawOverride =
        typeof seqObj?.narrative_sequence_id === 'string'
            ? seqObj.narrative_sequence_id.trim()
            : '';
    if (rawOverride && Object.prototype.hasOwnProperty.call(NARRATIVE_SEQUENCES, rawOverride)) {
        return NARRATIVE_SEQUENCES[rawOverride as NarrativeSequenceId];
    }

    const seqNum = Number(seqObj?.number || seqIdx + 1 || 1);
    if (seqList.length === 0 || seqList.length === 8) {
        const clamped = Math.min(8, Math.max(1, Number.isFinite(seqNum) ? Math.trunc(seqNum) : 1));
        return NARRATIVE_SEQUENCES[`SEQUENCE_${clamped}` as NarrativeSequenceId];
    }

    const actDef = resolveNarrativeActForSequence(seqIdx, seqList, seqObj);
    const sameActIndices: number[] = [];
    seqList.forEach((item, idx) => {
        if (resolveNarrativeActForSequence(idx, seqList, item).id === actDef.id) {
            sameActIndices.push(idx);
        }
    });
    const posInGroup = Math.max(0, sameActIndices.indexOf(seqIdx));
    const isTerminalInGroup =
        sameActIndices.length > 1
            ? posInGroup === sameActIndices.length - 1
            : actDef.id === 'ACT_3';

    if (actDef.id === 'ACT_1') {
        return isTerminalInGroup ? NARRATIVE_SEQUENCES.SEQUENCE_2 : NARRATIVE_SEQUENCES.SEQUENCE_1;
    }
    if (actDef.id === 'ACT_2A') {
        return isTerminalInGroup ? NARRATIVE_SEQUENCES.SEQUENCE_4 : NARRATIVE_SEQUENCES.SEQUENCE_3;
    }
    if (actDef.id === 'ACT_2B') {
        return isTerminalInGroup ? NARRATIVE_SEQUENCES.SEQUENCE_6 : NARRATIVE_SEQUENCES.SEQUENCE_5;
    }
    return isTerminalInGroup ? NARRATIVE_SEQUENCES.SEQUENCE_8 : NARRATIVE_SEQUENCES.SEQUENCE_7;
}

/**
 * Formats `<active_act_function>` and `<active_sequence_craft>` XML blocks for layered injection
 * directly above `<active_scene_narrative_style>` or `<available_narrative_styles>`.
 */
export function formatActiveActAndSequenceXml(
    actDef: NarrativeActDefinition,
    seqDef: NarrativeSequenceDefinition,
    scenePos?: { sceneIndex: number; totalScenes: number }
): string {
    const hasPos = Boolean(scenePos && scenePos.totalScenes > 0);
    const sceneOneBased = hasPos ? scenePos!.sceneIndex + 1 : 0;
    const totalScenes = hasPos ? scenePos!.totalScenes : 0;
    const posLine = hasPos ? `\n- Scene Position in Sequence: Scene ${sceneOneBased} of ${totalScenes}` : '';
    const posScopeNote = hasPos
        ? ` (apply strictly to beats belonging to Scene ${sceneOneBased} of ${totalScenes} in <scene_blueprint>; do not rush ahead to later scenes' turns)`
        : '';

    return `<active_act_function>
- Act Function Identifier: ${actDef.id} (${actDef.title} — ${actDef.sequenceScope})
- Macro Overview: ${actDef.context}
- Core Pacing & Stakes Rule: ${actDef.pacingStakesRule}
- Macro Act Directives:
${actDef.prompt}
</active_act_function>

<active_sequence_craft>
- Sequence Craft Identifier: ${seqDef.id} (${seqDef.title} — Parent: ${seqDef.parentActId})${posLine}
- Sequence Craft Overview: ${seqDef.context}
- AI Pitfall to Counter: ${seqDef.aiPitfallAddressed}
- Key Craft Elevation: ${seqDef.keyCraftElevation}
- Sequence Craft Directives${posScopeNote}:
${seqDef.prompt}
</active_sequence_craft>`;
}

/**
 * Concise structural `<active_act_function>` and `<active_sequence_craft>` blocks for the
 * Scene Agent (omits prose-level essays and negative pitfall framing).
 */
export function formatScenePlannerActAndSequenceXml(
    actDef: NarrativeActDefinition,
    seqDef: NarrativeSequenceDefinition
): string {
    return `<active_act_function>
Act ${actDef.actNumber}: ${actDef.title} (${actDef.sequenceScope})
Primary Job: ${actDef.primaryJob}
Pacing & Stakes Rule: ${actDef.pacingStakesRule}
Overview: ${actDef.context}
</active_act_function>

<active_sequence_craft>
Sequence Craft (${seqDef.title})
Focus: ${seqDef.context}
Key Craft Elevation: ${seqDef.keyCraftElevation}
</active_sequence_craft>`;
}

/**
 * Concise 3-4 line `<story_position>` condensation for the Writer and Style Polish passes
 * (<= 750 chars), keeping full act/sequence essays reserved for upstream Planners.
 */
export function formatWriterStoryPositionXml(
    actDef: NarrativeActDefinition,
    seqDef: NarrativeSequenceDefinition,
    scenePos?: { sceneIndex: number; totalScenes: number; totalSequences?: number; formLabel?: string }
): string {
    const hasPos = Boolean(scenePos && scenePos.totalScenes > 0);
    const sceneLabel = hasPos
        ? ` — Scene ${scenePos!.sceneIndex + 1} of ${scenePos!.totalScenes}`
        : '';
    const seqTotalLabel = scenePos?.totalSequences ? ` of ${scenePos.totalSequences}` : '';
    const formPrefix = scenePos?.formLabel ? `${scenePos.formLabel} · ` : '';

    const lines = [
        `${formPrefix}Act ${actDef.actNumber} (${actDef.title}) · Sequence ${seqDef.sequenceNumber}${seqTotalLabel} (${seqDef.title})${sceneLabel}`,
        `Act Purpose: ${actDef.primaryJob}`,
        `Sequence Focus: ${seqDef.context}`,
        `Pacing Cue: ${actDef.pacingStakesRule}`
    ];
    return `<story_position>\n${lines.join('\n')}\n</story_position>`;
}
