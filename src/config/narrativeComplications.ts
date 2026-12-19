/**
 * @module config/narrativeComplications
 * Grounded literary story sparks for Sequence/Scene planning and micro-complications
 * for the Writing Agent's Author's-Desk `draw_scene_complication` tool.
 */

export const SEQUENCE_PLANNING_SPARKS: readonly string[] = [
    'A minor favor owed from earlier is called in at the worst possible moment.',
    'Two characters realize they were both lied to by the same absent person, for opposite reasons.',
    'A practical obstacle (a jammed lock, a missed ferry, a dead battery) forces two reluctant people to wait together.',
    'Someone tries to keep the peace by softening a truth, and the omission causes a worse misunderstanding.',
    'A character gets exactly what they asked for, only to discover the maintenance cost or social price.',
    'An uninvolved bystander overhears or interrupts just as a private bargain is about to settle.',
    'A shared routine breaks down because one person quietly changed the rules without telling the other.',
    'An item meant as reassurance or a peace offering lands as an insult instead.',
    'Someone misreads a genuine moment of exhaustion or grief as coldness or calculation.',
    'A character must choose between protecting their dignity and getting help they actually need.',
    'An old habit betrays what a character is trying hard to hide in a formal or guarded setting.',
    'A small triumph creates an immediate logistical mess that someone else has to clean up.',
    'Two allies disagree on a tiny, concrete detail that quietly exposes a deeper divide in values.',
    'A promised backup, message, or delivery arrives late—right after the characters improvised a riskier fix.',
    'Someone offers unexpected grace or competence, disarming a character who came braced for a fight.',
    'A character catches themselves sounding like the very person they resent or swore not to become.',
    'Information meant to stay compartmentalized leaks through a casual, ordinary remark.',
    'A physical space shifts from shelter to trap when the weather, crowd, or schedule turns.',
    'Someone asks a simple, literal question that nobody in the room knows how to answer honestly.',
    'A character sacrifices a small personal comfort or keepsake to buy time or leverage.',
    'An ally succeeds at their part of the plan in a way that accidentally ruins the next step.',
    'A deadline moves up without warning, forcing half-finished preparation onto the stage.',
    'Two characters bond briefly over an absurd shared inconvenience right before their loyalties collide.',
    'A character notices a tiny discrepancy in someone else’s story and decides whether to press it now or pocket it.'
];

export type ProseComplicationKind =
    | 'interruption'
    | 'slip_of_tongue'
    | 'status_flip'
    | 'awkward_cost'
    | 'unexpected_grace';

export const PROSE_MICRO_COMPLICATIONS: Readonly<Record<ProseComplicationKind, readonly string[]>> = {
    interruption: [
        'A routine noise or bystander’s errand cuts across the moment right before someone finishes their thought.',
        'A physical task demands both hands—spilling, catching, or steadying something—forcing the conversation to pause mid-beat.',
        'Someone enters or calls from the doorway with an ordinary request that forces both characters to mask their tension.'
    ],
    slip_of_tongue: [
        'A character uses a word, name, or past-tense detail that reveals more familiarity—or doubt—than they meant to show.',
        'Someone starts to offer an excuse, catches themselves halfway, and pivots too quickly.',
        'A casual remark lands closer to a nerve than intended, leaving a beat of unmistakable stillness.'
    ],
    status_flip: [
        'The person who seemed to hold the leverage realizes they lack one practical detail the other person controls.',
        'A quiet, understated question turns a defensive character into the one explaining themselves.',
        'An expected confrontation deflates when one person simply agrees to the hardest part and asks what comes next.'
    ],
    awkward_cost: [
        'Getting what they want in this beat leaves a visible mess, debt, or hurt expression they cannot immediately smooth over.',
        'A practical shortcut works, but damages a tool, keepsake, or piece of goodwill they will miss later.',
        'Winning the point in front of someone else quietly costs them the private honesty they actually needed.'
    ],
    unexpected_grace: [
        'A character who was braced for blame or mockery receives a small, matter-of-fact kindness instead.',
        'Someone silently handles a minor, thankless detail for the other person without making a speech about it.',
        'A tense exchange softens for half a beat over a shared piece of dry humor or ordinary human clumsiness.'
    ]
};

function hashSeed(seed: string | number): number {
    const str = String(seed ?? 'ellipsis');
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

/**
 * Deterministically picks `count` non-jargon story sparks for upstream Sequence/Scene planning.
 */
export function sampleSequencePlanningSparks(seed: string | number, count = 2): string {
    if (count <= 0 || SEQUENCE_PLANNING_SPARKS.length === 0) return '';
    const total = SEQUENCE_PLANNING_SPARKS.length;
    const take = Math.min(count, total);
    let h = hashSeed(seed);
    const chosen: string[] = [];
    const used = new Set<number>();
    while (chosen.length < take) {
        const idx = h % total;
        if (!used.has(idx)) {
            used.add(idx);
            chosen.push(SEQUENCE_PLANNING_SPARKS[idx]);
        }
        h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    }
    const bullets = chosen.map((s) => `- ${s}`).join('\n');
    return `<optional_story_sparks>\n${bullets}\n</optional_story_sparks>`;
}

/**
 * Draws a grounded dramatic micro-complication for the Writer's `draw_scene_complication` tool.
 */
export function drawProseComplication(
    kind?: string,
    seed?: string
): { kind: ProseComplicationKind; prompt: string } {
    const kinds = Object.keys(PROSE_MICRO_COMPLICATIONS) as ProseComplicationKind[];
    const normalized = String(kind || '').trim().toLowerCase() as ProseComplicationKind;
    const resolvedKind: ProseComplicationKind = kinds.includes(normalized)
        ? normalized
        : kinds[hashSeed(seed || Date.now()) % kinds.length];
    const pool = PROSE_MICRO_COMPLICATIONS[resolvedKind];
    const idx = hashSeed(`${resolvedKind}:${seed || Date.now()}`) % pool.length;
    return {
        kind: resolvedKind,
        prompt: pool[idx]
    };
}
