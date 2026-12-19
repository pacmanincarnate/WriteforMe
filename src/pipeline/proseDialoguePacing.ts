/**
 * @module pipeline/proseDialoguePacing
 * Scene-first dialogue profile resolution and natural editorial `<dialogue_guidance>` generation.
 */

import type { SceneBlueprint } from '@/types';
import { isSerializationPlaceholder } from '@/utils';
import type {
    ProseContextCastMember,
    ProseContextStoryInput,
    RollingDialogueStat
} from './proseContextTypes';

export type DialogueProfileKind =
    | 'SOLO'
    | 'SPARSE'
    | 'BALANCED'
    | 'CONVERSATIONAL'
    | 'AUDIO_DRAMA_SOLO'
    | 'AUDIO_DRAMA_MULTI';

export interface SceneDialogueProfile {
    kind: DialogueProfileKind;
    minRatio: number;
    targetRange: [number, number];
    presentCount: number;
    presentNames: string[];
    rollingDensity: number | null;
    rollingNote: string;
}

interface DialogueTargetBlockInput {
    storyToUse: ProseContextStoryInput;
    scene: SceneBlueprint & Record<string, unknown>;
    activeCast: ProseContextCastMember[];
    rollingDialogueStats: RollingDialogueStat[];
}

function collectPresentCharacterNames(
    scene: SceneBlueprint & Record<string, unknown>,
    activeCast: ProseContextCastMember[]
): string[] {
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
    return presentChars;
}

/**
 * Resolves the scene-first dialogue profile from cast count, narrative mode, scene beats,
 * and rolling 3-scene dialogue density.
 */
export function resolveSceneDialogueProfile({
    storyToUse,
    scene,
    activeCast,
    rollingDialogueStats
}: DialogueTargetBlockInput): SceneDialogueProfile {
    const presentNames = collectPresentCharacterNames(scene, activeCast);
    const presentCount = presentNames.length;
    const isSolo = presentCount <= 1;

    let priorWords = 0;
    let priorDialogue = 0;
    (rollingDialogueStats || []).forEach((ps) => {
        priorWords += ps.wordCount || 0;
        priorDialogue += ps.dialogueWords || 0;
    });
    const rollingDensity = priorWords > 0 ? priorDialogue / priorWords : null;

    if (storyToUse.writing_mode === 'audio_drama') {
        return {
            kind: isSolo ? 'AUDIO_DRAMA_SOLO' : 'AUDIO_DRAMA_MULTI',
            minRatio: isSolo ? 0.3 : 0.65,
            targetRange: isSolo ? [0.35, 0.7] : [0.75, 0.9],
            presentCount,
            presentNames,
            rollingDensity,
            rollingNote: ''
        };
    }

    if (isSolo) {
        return {
            kind: 'SOLO',
            minRatio: 0,
            targetRange: [0, 0.08],
            presentCount,
            presentNames,
            rollingDensity,
            rollingNote: ''
        };
    }

    const modeId = String(scene.dominant_narrative_mode || '').toUpperCase();
    const modalityStr = Array.isArray(scene.modality_hand)
        ? scene.modality_hand.join(' ').toUpperCase()
        : '';
    const sceneText = `${scene.title || ''} ${scene.objective || scene.goal || ''} ${
        scene.scene_events || ''
    } ${scene.atmospheric_overview || ''}`.toLowerCase();

    const isSparseScene =
        modalityStr.includes('SUSPENDED_TENSION') ||
        modeId === 'ATMOSPHERIC_SUSPENSE' ||
        modeId === 'KINETIC_ACTION' ||
        modeId === 'ENVIRONMENTAL_IMMERSION' ||
        modeId === 'REFLECTION' ||
        modeId === 'ALTERED_STATE' ||
        /\b(?:stealth|silent|silence|quiet|stalk|chase|pursuit|ambush|flee|watchful|wordless|without speaking)\b/.test(
            sceneText
        );

    if (isSparseScene) {
        return {
            kind: 'SPARSE',
            minRatio: 0.08,
            targetRange: [0.1, 0.2],
            presentCount,
            presentNames,
            rollingDensity,
            rollingNote: ''
        };
    }

    const isConversationalScene =
        modeId === 'VERBAL_SPARRING' ||
        modeId === 'SOCIAL_INTRIGUE' ||
        modeId === 'LIGHTHEARTED' ||
        modeId === 'EMOTIONAL_RUPTURE' ||
        modeId === 'COVER_AND_BLUFF' ||
        modeId === 'RELATIONAL' ||
        /\b(?:argument|arguing|interrogat|negotiat|banter|confess|debate|confront|conversation|parley|dinner|reunion)\b/.test(
            sceneText
        );

    if (isConversationalScene) {
        return {
            kind: 'CONVERSATIONAL',
            minRatio: 0.25,
            targetRange: [0.3, 0.45],
            presentCount,
            presentNames,
            rollingDensity,
            rollingNote: ''
        };
    }

    let rollingNote = '';
    if (rollingDensity !== null && priorWords >= 250) {
        if (rollingDensity < 0.15) {
            rollingNote =
                'Recent scenes have been unusually quiet; let characters speak more openly here so tension and subtext play out aloud.';
        } else if (rollingDensity > 0.45) {
            rollingNote =
                'Recent scenes have been very talk-heavy; give physical action, silence, and sensory atmosphere room to breathe alongside the dialogue.';
        }
    }

    return {
        kind: 'BALANCED',
        minRatio: 0.15,
        targetRange: [0.2, 0.35],
        presentCount,
        presentNames,
        rollingDensity,
        rollingNote
    };
}

/** Builds the `<dialogue_guidance>` block for the prose prompt. */
export function buildDialogueTargetBlock(input: DialogueTargetBlockInput): string {
    const profile = resolveSceneDialogueProfile(input);
    const { scene } = input;

    if (profile.kind === 'AUDIO_DRAMA_SOLO') {
        const soloName = profile.presentNames[0] || String(scene.pov_character || 'Protagonist');
        return `<dialogue_guidance>
Audio Drama Solo Scene (${soloName}): Fulfill the scene's target length through grounded solo speech—thinking aloud, reacting to physical obstacles, or speaking over comms—paired with cohesive "Narrator: " staging paragraphs.
</dialogue_guidance>`;
    }

    if (profile.kind === 'AUDIO_DRAMA_MULTI') {
        const charNames = profile.presentNames.join(', ');
        return `<dialogue_guidance>
Audio Drama Multi-Character Scene (${charNames}): Carry 75%–90% of the script through sustained, multi-turn character dialogue (typically 40–65+ turns with Drama-3 vocal cues), supported by concise, unified "Narrator: " staging paragraphs (~15%–25%).
</dialogue_guidance>`;
    }

    if (profile.kind === 'SOLO') {
        const soloName = profile.presentNames[0] || String(scene.pov_character || 'the POV character');
        return `<dialogue_guidance>
Solo Scene (${soloName} alone): Let action, sensory observation, and interiority carry the scene naturally. Do not invent forced muttering or theatrical monologues; use spoken words only if a real moment motivates them.
</dialogue_guidance>`;
    }

    const charNames = profile.presentNames.join(', ');
    if (profile.kind === 'SPARSE') {
        return `<dialogue_guidance>
Quiet / Action-Focused Scene (${charNames}): Keep spoken lines economical and deliberate (roughly 10%–20% of the scene). Let physical blocking, silence, and subtext carry most of the weight without turning the scene into a silent pantomime when a sharp line or exchange belongs.
</dialogue_guidance>`;
    }

    if (profile.kind === 'CONVERSATIONAL') {
        return `<dialogue_guidance>
Talk-Forward Scene (${charNames}): Dialogue is the main engine of friction and revelation here (roughly 30%–45% of the scene). Give characters real back-and-forth exchanges, interruptions, and distinct speech rhythms anchored by physical beats.
</dialogue_guidance>`;
    }

    return `<dialogue_guidance>
Balanced Scene (${charNames}): Aim for natural, back-and-forth conversation woven with physical action and interiority (roughly 20%–35% of the scene). Let dialogue carry genuine subtext and push the scene forward rather than summarizing interactions.${
        profile.rollingNote ? `\n${profile.rollingNote}` : ''
    }
</dialogue_guidance>`;
}
