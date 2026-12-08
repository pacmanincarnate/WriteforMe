/**
 * @module pipeline/proseDialoguePacing
 * Dialogue pacing target block: present-character parsing plus per-mode density rules.
 */

import type { SceneBlueprint } from '@/types';
import { isSerializationPlaceholder } from '@/utils';
import type {
    ProseContextCastMember,
    ProseContextStoryInput,
    RollingDialogueStat
} from './proseContextTypes';

interface DialogueTargetBlockInput {
    storyToUse: ProseContextStoryInput;
    scene: SceneBlueprint & Record<string, unknown>;
    activeCast: ProseContextCastMember[];
    rollingDialogueStats: RollingDialogueStat[];
}

/** Builds the <dialogue_pacing_target> block for the prose prompt. */
export function buildDialogueTargetBlock({
    storyToUse,
    scene,
    activeCast,
    rollingDialogueStats
}: DialogueTargetBlockInput): string {
// Build context-aware dialogue pacing target
const rawPresent: unknown[] = [
    ...(Array.isArray(scene.characters_present)
        ? scene.characters_present
        : scene.characters_present
          ? [scene.characters_present]
          : []),
    ...(Array.isArray(activeCast) ? activeCast : activeCast ? [activeCast] : [])
];
const presentChars: string[] = [];
rawPresent.forEach((c) => {
    if (!c) return;
    if (typeof c === 'string') {
        c.split(/[,;\n]+|(?:\band\b)/i)
            .map((str) => str.trim().replace(/^-\s*/, ''))
            .filter(
                (x) => x && !isSerializationPlaceholder(x) && x.toLowerCase() !== 'narrator'
            )
            .forEach((x) => {
                if (!presentChars.some((cn) => cn.toLowerCase() === x.toLowerCase())) {
                    presentChars.push(x);
                }
            });
    } else if (
        typeof c === 'object' &&
        'name' in c &&
        typeof (c as { name?: unknown }).name === 'string'
    ) {
        const cn = String((c as { name: string }).name).trim();
        if (
            cn &&
            !isSerializationPlaceholder(cn) &&
            cn.toLowerCase() !== 'narrator' &&
            !presentChars.some((existing) => existing.toLowerCase() === cn.toLowerCase())
        ) {
            presentChars.push(cn);
        }
    }
});
const isSolo = presentChars.length <= 1;

let dialogueTargetBlock: string;
if (storyToUse.writing_mode === 'audio_drama') {
    if (isSolo) {
        const soloName = presentChars[0] || scene.pov_character || 'Protagonist';
        dialogueTargetBlock = `
<dialogue_pacing_target>
- Scene Mode: AUDIO DRAMA SOLO SCENE (1 speaking character present: ${soloName})
- Full-Length Execution & Unified Narration: Fulfill the full scene TARGET LENGTH through rich, grounded solo vocalizations from ${soloName} (muttering calculations, reacting aloud to physical obstacles, addressing off-stage voices or comms across multi-sentence turns) paired with vivid, unified single-chunk "Narrator: " paragraphs holding all contiguous narration sentences for each staging beat.
</dialogue_pacing_target>
`;
    } else {
        const charNames = presentChars.join(', ');
        dialogueTargetBlock = `
<dialogue_pacing_target>
- Scene Mode: AUDIO DRAMA MULTI-CHARACTER SCENE (${presentChars.length} speaking characters present: ${charNames})
- Target Spoken Balance & Full Length: Fulfill the entire scene TARGET LENGTH by allocating 75%–90% of spoken words to rich, sustained character dialogue across 40–65+ turns (letting argumentative, persuasive, or emotional turns run 2–4+ breath-unit sentences with mid-line [pivots]), paired with ~15%–25% Narrator staging.
- Unified Narration & Sustained Exchanges: Propel every beat of the scene through extended multi-turn character exchanges (3–6+ consecutive character turns), carrying reactions, tension, and room awareness inside character speech and Drama-3 vocal cues. Consolidate each Narrator staging beat into ONE unified, cohesive "Narrator: " paragraph before handing the floor back to character dialogue.
</dialogue_pacing_target>
`;
    }
} else if (isSolo) {
    const soloName = presentChars[0] || scene.pov_character || 'Protagonist';
    dialogueTargetBlock = `
<dialogue_pacing_target>
- Scene Mode: SOLO SCENE (1 character present: ${soloName})
- Target Dialogue Density: Minimum 2% of scene word count (typically 2%–5%, approx. 20–60 words of spoken dialogue; dialogue must never be 0%).
- Directive: The character is physically alone in this scene. Do NOT invent artificial, theatrical monologues or long walls of spoken dialogue to hit generic dialogue quotas. Instead, satisfy the spoken dialogue mandate through authentic, grounded solo vocalizations: muttering curses under their breath, whispering quietly under their breath, vocalizing frustration at equipment, addressing an inanimate obstacle, or checking a dead comms channel. Spoken dialogue must feel psychologically grounded in an isolated character coping with stress. Spoken dialogue is strictly required—0% dialogue is never acceptable.
</dialogue_pacing_target>
`;
} else {
    let priorWords = 0;
    let priorDialogue = 0;
    (rollingDialogueStats || []).forEach((ps) => {
        priorWords += ps.wordCount || 0;
        priorDialogue += ps.dialogueWords || 0;
    });
    const priorDensity = priorWords > 0 ? priorDialogue / priorWords : 0.25;
    const charNames = presentChars.join(', ');

    let targetPacingMode = 'BALANCED';
    let targetDensityRange =
        'Minimum 20% of scene word count (baseline minimum: at least 20%, typically 20%–35%, approx. 300–600 words of spoken dialogue across multi-turn exchanges; dialogue must never be 0%)';
    let pacingDirective =
        "Multiple characters are present. Spoken dialogue is the primary engine of interpersonal tension, relationship friction, and dramatic velocity. Banish silent pantomime where characters merely gesticulate. Characters must actively converse, argue, challenge each other's assumptions, process recent trauma out loud, and verbalize consequences together. Ensure dialogue consists of substantive back-and-forth exchanges rather than isolated barked orders. The target percentage represents a mandatory minimum threshold.";

    if (priorDensity > 0.4) {
        targetPacingMode = 'PHYSICAL_IMMEDIACY';
        targetDensityRange =
            'Minimum 5% of scene word count (baseline minimum: at least 5%, typically 5%–15%, approx. 80–250 words of spoken dialogue; dialogue must never be 0%)';
        pacingDirective = `The preceding scenes were heavily dialogue-driven (prior rolling density: ${(priorDensity * 100).toFixed(1)}%). Ground the narrative in physical reality, spatial movement, sensory atmosphere, and environmental interaction. Dialogue must be sparse, tense, and essential, relying on bodily actions and spatial consequences rather than extended conversations. Spoken dialogue is still mandatory—the 5% target is a strict minimum baseline, not an invitation for 0% dialogue.`;
    } else if (priorDensity < 0.15 && priorWords > 0) {
        targetPacingMode = 'CONVERSATIONAL_COLLISION';
        targetDensityRange =
            'Minimum 35% of scene word count (baseline minimum: at least 35%, typically 35%–50%, approx. 500–850 words of spoken dialogue across active exchanges)';
        pacingDirective = `The preceding scenes had low dialogue density (prior rolling density: ${(priorDensity * 100).toFixed(1)}%). Accelerate interpersonal friction through active back-and-forth dialogue, verbal sparring, revelations, confessions, and direct verbal collision. Dialogue must meet or exceed this minimum baseline.`;
    }

    const minPct =
        targetPacingMode === 'PHYSICAL_IMMEDIACY'
            ? '5%'
            : targetPacingMode === 'CONVERSATIONAL_COLLISION'
              ? '35%'
              : '20%';

    dialogueTargetBlock = `
<dialogue_pacing_target>
- Scene Mode: MULTI-CHARACTER SCENE (${presentChars.length} characters present: ${charNames})
- Dynamic Pacing Mode: ${targetPacingMode}
- Target Dialogue Density: ${targetDensityRange}
- Mandatory Minimum Rule: The specified percentage is a strict MINIMUM baseline. Under no circumstances is 0% dialogue permitted.
- 3-Scene Rolling Window Status: Prior scenes in the rolling window averaged ${(priorDensity * 100).toFixed(1)}% dialogue (minimum required baseline for this scene is ${minPct}).
- Directive: ${pacingDirective}
</dialogue_pacing_target>
`;
}
    return dialogueTargetBlock;
}
