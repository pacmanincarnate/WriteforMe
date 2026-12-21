/**
 * @module pipeline/continuityRsiAndClues
 * Retroactive State Injection (RSI) for missing character items/facts and
 * retroactive secret-clue seeding into preceding drafted scene prose.
 */

import { isAudioDramaScriptText, normalizeAudioDramaScript } from '@/domain/audio';
import { computeChangeRatio, SURGICAL_MAX_CHANGE_RATIO } from '@/domain/editing';
import {
    commitPinnedFlag,
    ensureCharacterRefEntity,
    migrateLegacyStoryToUnifiedMemory,
    resolveOrCreateEntity,
    type LegacyMigratableStory
} from '@/domain/memory';
import { PROMPTS, getSurgicalPromptForMode } from '@/prompts';
import { storyStore } from '@/services/storage';
import type { UnifiedStoryMemory } from '@/types';
import {
    asArray,
    asOptionalRecord,
    asRecord,
    asString,
    asStringArray,
    extractErrorMessage,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { applySurgicalEditsWithRetry } from './surgicalPatch';

export interface RsiSlotResult {
    slot: {
        seqIdx: number;
        sceneIdx: number;
        sId: string;
        prose: string;
        sceneTitle: string;
        seqNumber: number;
    };
    item: string;
}

/** TIER 6.3: Retroactive State Injection (RSI) for missing character items/facts. */
export async function checkAndExecuteRSI(
    ctx: PipelineRuntimeContext,
    reason: string,
    currentStory: PipelineStory
): Promise<RsiSlotResult | null> {
    const match = reason.match(/([a-zA-Z\s]+)\s+(?:does not possess|lacks|needs|missing)\s+\[(.*?)\]/i);
    if (!match) return null;

    const charName = match[1].trim();
    const item = match[2].trim();

    ctx.showToast(
        `RSI: Triggered for ${charName} lacking [${item}]. Finding open context slot...`,
        'info'
    );

    let openSlot: RsiSlotResult['slot'] | null = null;
    const sequences = asArray<Record<string, unknown>>(currentStory.sequences);
    const scenesMap = asRecord(currentStory.scenes);
    const proseMap = asRecord(currentStory.prose);

    for (let seqIdx = 0; seqIdx < sequences.length; seqIdx++) {
        const sequence = asRecord(sequences[seqIdx]);
        const scenes = asArray<Record<string, unknown>>(scenesMap[`${seqIdx}`]);
        for (let sceneIdx = 0; sceneIdx < scenes.length; sceneIdx++) {
            const scene = asRecord(scenes[sceneIdx]);
            const sId = `${seqIdx}-${sceneIdx}`;

            const rawCast = scene.characters_present;
            const sCast = Array.isArray(rawCast) ? rawCast : asStringArray(rawCast);
            const hasChar = sCast.some((c) => {
                if (typeof c === 'string') return c.toLowerCase() === charName.toLowerCase();
                const cRec = asOptionalRecord(c);
                const cName = asString(cRec?.name);
                return Boolean(cName && cName.toLowerCase() === charName.toLowerCase());
            });
            if (hasChar) {
                const proseEntry = asOptionalRecord(proseMap[sId]);
                const finalText = asString(proseEntry?.final);
                if (finalText) {
                    openSlot = {
                        seqIdx,
                        sceneIdx,
                        sId,
                        prose: finalText,
                        sceneTitle: asString(scene.title),
                        seqNumber: Number(sequence.number || seqIdx + 1)
                    };
                    break;
                }
            }
        }
        if (openSlot) break;
    }

    if (!openSlot) {
        console.warn(`RSI: No open context slot found for ${charName} to acquire [${item}].`);
        return null;
    }

    ctx.setLoadingStep(
        `RSI: Injecting [${item}] into Sequence ${openSlot.seqNumber}, Scene ${openSlot.sceneIdx + 1}...`
    );

    const isAudioMode =
        asString(currentStory.writing_mode) === 'audio_drama' || isAudioDramaScriptText(openSlot.prose);
    const sysPrompt = getSurgicalPromptForMode(PROMPTS.rsiPrompt, isAudioMode);
    const rsiUserPrompt = `<original_text>
${openSlot.prose}
</original_text>

<injection_mandate>
Seamlessly insert the following detail: "Seamlessly include an action where ${charName} acquires or pockets the item: "${item}"."
Ensure this is done subtly (e.g. pocketing an item, glancing at a document, mentioning a fact). Do not change the scene's emotional climax or outcome.
</injection_mandate>

BEGIN RETROACTIVE STATE INJECTION`;
    const rsiOutput = await ctx.callAI(
        rsiUserPrompt,
        sysPrompt,
        false,
        'Surgical RSI Injector',
        'review'
    );
    const surgicalReport = await applySurgicalEditsWithRetry(ctx, {
        originalText: openSlot.prose,
        blocksText: rsiOutput,
        systemPrompt: sysPrompt,
        logName: 'Surgical RSI Injector',
        modelSize: 'review'
    });
    if (!surgicalReport.applied.length) {
        console.warn('RSI: no surgical edits could be applied');
        return null;
    }
    const newProse = isAudioMode ? normalizeAudioDramaScript(surgicalReport.text) : surgicalReport.text;
    const changeRatio = computeChangeRatio(openSlot.prose, newProse);
    if (changeRatio > SURGICAL_MAX_CHANGE_RATIO) {
        console.warn(
            `Edit rejected: would change ${Math.round(changeRatio * 100)}% of the scene (limit 60%)`
        );
        return null;
    }

    const sceneIdStr = `${openSlot.seqNumber}.${openSlot.sceneIdx + 1}`;
    const resolvedSlot = openSlot;
    ctx.setStory((prev) => {
        const nextProse = { ...asRecord(prev.prose) };
        nextProse[resolvedSlot.sId] = {
            ...asRecord(nextProse[resolvedSlot.sId]),
            final: newProse
        };

        const nextBeats = { ...asRecord(prev.beats) };
        const existingSceneBeats = asArray<Record<string, unknown>>(nextBeats[resolvedSlot.sId]);
        if (existingSceneBeats.length > 0) {
            const beat = { ...existingSceneBeats[0] };
            const note = `[Metadata RSI: ${charName} acquires ${item}]`;
            const beatDesc = asString(beat.description);
            if (!beatDesc.includes(note)) {
                beat.description = `${beatDesc.trim()} ${note}`;
            }
            const clonedBeats = [...existingSceneBeats];
            clonedBeats[0] = beat;
            nextBeats[resolvedSlot.sId] = clonedBeats;
        }

        const rawMem = prev.memory as UnifiedStoryMemory | undefined;
        const nextMem: UnifiedStoryMemory =
            rawMem?.version === 1
                ? (JSON.parse(JSON.stringify(rawMem)) as UnifiedStoryMemory)
                : migrateLegacyStoryToUnifiedMemory({ ...prev } as LegacyMigratableStory);
        const charRef = ensureCharacterRefEntity(nextMem, { name: charName }, '0.0');
        const objRes = resolveOrCreateEntity(
            nextMem,
            { primitive: 'object', subtype: 'key_item', canonical_name: item, attached_to: charRef.id },
            sceneIdStr
        );
        commitPinnedFlag(
            nextMem,
            {
                entity_id: objRes.id || charRef.id,
                statement: `${charName} acquires ${item} (retroactively injected into Sequence ${openSlot.seqNumber}, Scene ${openSlot.sceneIdx + 1})`
            },
            sceneIdStr
        );
        return {
            ...prev,
            prose: nextProse,
            beats: nextBeats,
            memory: nextMem
        };
    });

    ctx.showToast(surgicalReport.summary, surgicalReport.failed.length ? 'warning' : 'success');
    return { slot: openSlot, item };
}

/** Retroactively injects a secret clue directive into preceding drafted scene prose via RSI. */
export async function retroactivelyInjectClue(
    ctx: PipelineRuntimeContext,
    secretId: string,
    clueIdx: number,
    currentStory: PipelineStory = ctx.getStory()
): Promise<{
    slot: RsiSlotResult['slot'];
    newProse: string;
} | null> {
    if (!currentStory || !Array.isArray(currentStory.secret_vault)) {
        ctx.showToast('No secret vault found in story.', 'error');
        return null;
    }
    const secretVault = asArray<Record<string, unknown>>(currentStory.secret_vault);
    const secret = secretVault.find((s) => asString(s.id) === secretId);
    if (!secret) {
        ctx.showToast(`Secret "${secretId}" not found in vault.`, 'error');
        return null;
    }
    const clueList = Array.isArray(secret.clue_schedule)
        ? asArray<Record<string, unknown>>(secret.clue_schedule)
        : asArray<Record<string, unknown>>(secret.clues);
    const clue = asOptionalRecord(clueList[clueIdx]);
    if (!clue) {
        ctx.showToast('Specified clue not found on secret.', 'error');
        return null;
    }
    if (clue.seeded_in_prose) {
        ctx.showToast('This clue is already marked as seeded in prose.', 'info');
        return null;
    }

    const targetSeqNum = Number(clue.sequence_number || 2);
    let openSlot: RsiSlotResult['slot'] | null = null;
    const sequences = asArray<Record<string, unknown>>(currentStory.sequences);
    const seqIdx = sequences.findIndex((sq) => Number(sq.number) === targetSeqNum);
    const actualSeqIdx = seqIdx !== -1 ? seqIdx : targetSeqNum - 1;
    const scenesMap = asRecord(currentStory.scenes);
    const proseMap = asRecord(currentStory.prose);
    const scenes = asArray<Record<string, unknown>>(scenesMap[String(actualSeqIdx)]);

    for (let scIdx = 0; scIdx < scenes.length; scIdx++) {
        const scene = asRecord(scenes[scIdx]);
        const sId = `${actualSeqIdx}-${scIdx}`;
        const proseObj = asOptionalRecord(proseMap[sId]);
        const proseContent = asString(proseObj?.final) || asString(proseObj?.prose);
        if (proseObj && proseContent) {
            openSlot = {
                seqIdx: actualSeqIdx,
                sceneIdx: scIdx,
                sId,
                prose: proseContent,
                sceneTitle: asString(scene.title),
                seqNumber: targetSeqNum
            };
            break;
        }
    }

    if (!openSlot) {
        ctx.showToast(
            `No drafted prose found in Sequence ${targetSeqNum} to inject clue into.`,
            'warning'
        );
        return null;
    }

    ctx.setLoading(true);
    ctx.setLoadingStep(
        `RSI: Surgically injecting clue into Sequence ${openSlot.seqNumber}, Scene ${openSlot.sceneIdx + 1}...`
    );

    try {
        const isAudioMode =
            asString(currentStory.writing_mode) === 'audio_drama' ||
            isAudioDramaScriptText(openSlot.prose);
        const sysPrompt = getSurgicalPromptForMode(PROMPTS.rsiPrompt, isAudioMode);
        const rsiUserPrompt = `<original_text>
${openSlot.prose}
</original_text>

<injection_mandate>
Seamlessly insert the following subtle behavioral action or environmental detail:
"${asString(clue.behavioral_directive)}"
(Narrative Motivation/Cover Reason: ${asString(clue.benign_reason) || 'Natural character habit or circumstance'})

Ensure this is integrated seamlessly and naturally into the existing action without changing the scene's emotional climax, dialogue balance, or outcome.
</injection_mandate>

BEGIN RETROACTIVE STATE INJECTION`;

        const rsiOutput = await ctx.callAI(
            rsiUserPrompt,
            sysPrompt,
            false,
            'Surgical Secret Clue Injector',
            'review'
        );
        const surgicalReport = await applySurgicalEditsWithRetry(ctx, {
            originalText: openSlot.prose,
            blocksText: rsiOutput,
            systemPrompt: sysPrompt,
            logName: 'Surgical Secret Clue Injector',
            modelSize: 'review'
        });

        if (!surgicalReport.applied.length) {
            ctx.showToast('RSI: Could not apply surgical edits cleanly.', 'warning');
            return null;
        }

        const newProse = isAudioMode
            ? normalizeAudioDramaScript(surgicalReport.text)
            : surgicalReport.text;
        const changeRatio = computeChangeRatio(openSlot.prose, newProse);
        if (changeRatio > SURGICAL_MAX_CHANGE_RATIO) {
            ctx.showToast(
                `RSI rejected: Would alter ${(changeRatio * 100).toFixed(0)}% of the scene (limit 60%).`,
                'warning'
            );
            return null;
        }

        const updatedVault = secretVault.map((s) => {
            if (asString(s.id) !== secretId) return s;
            const existingClues = Array.isArray(s.clue_schedule)
                ? asArray<Record<string, unknown>>(s.clue_schedule)
                : asArray<Record<string, unknown>>(s.clues);
            const sClues = existingClues.map((c, i) =>
                i === clueIdx ? { ...c, seeded_in_prose: true } : c
            );
            return {
                ...s,
                status: s.status === 'dormant' ? 'seeded' : s.status,
                clue_schedule: sClues
            };
        });

        const resolvedSlot = openSlot;
        ctx.setStory((prev) => {
            const nextProse = { ...asRecord(prev.prose) };
            nextProse[resolvedSlot.sId] = {
                ...asRecord(nextProse[resolvedSlot.sId]),
                final: newProse
            };
            const merged: PipelineStory = {
                ...prev,
                prose: nextProse,
                secret_vault: updatedVault
            };
            const mergedId = asString(merged.id);
            if (mergedId) {
                storyStore.saveStory(mergedId, merged).catch((err) => {
                    console.warn('Failed saving RSI clue prose:', err);
                });
            }
            return merged;
        });

        ctx.showToast(
            `Surgically seeded clue into Sequence ${openSlot.seqNumber}, Scene ${openSlot.sceneIdx + 1}!`,
            'success'
        );
        return { slot: openSlot, newProse };
    } catch (err) {
        console.error('Retroactive clue injection error:', err);
        ctx.showToast(`Failed to inject clue: ${extractErrorMessage(err)}`, 'error');
        return null;
    } finally {
        ctx.setLoading(false);
    }
}
