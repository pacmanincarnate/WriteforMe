/**
 * @module pipeline/escalationCharacterSpawn
 * Dynamic character spawning from reviewer/generator briefs, with upstream name audit and cascade.
 */

import { nameAuditMode } from '@/domain/checks/checkMode';
import {
    cleanCharacterNameFromVoiceProfile,
    isValidVoiceDesignProfile,
    synthesizeVoiceDesignProfile,
    type AudioStoryLike,
    type VoiceCastMember
} from '@/domain/audio';
import { splitCharacterRole } from '@/domain/cast';
import {
    applyCascadingNameReplacements as domainApplyCascadingNameReplacements,
    auditEntityNamesAndPlaces as domainAuditEntityNamesAndPlaces
} from '@/domain/slop';
import type { CastMember, Story } from '@/types';
import { decodeXmlEntities, extractTag, extractTagList } from '@/utils';
import {
    asArray,
    asOptionalRecord,
    asRecord,
    asString,
    asStringArray,
    type PipelineRuntimeContext
} from './context';
import { computeSpawnedCharacterVoiceSeed, repairBannedEntitiesWithAI } from './continuityPipeline';
import type { EscalationCharacterBrief } from './escalationTypes';

export interface CharacterSpawnContext {
    ctx: PipelineRuntimeContext;
    spawningContext: string;
    activeChapNum: number;
    activeSceneNum: number;
    spawnedBriefs: EscalationCharacterBrief[];
}

export async function spawnNewCharacters(
    spawnCtx: CharacterSpawnContext,
    briefs: EscalationCharacterBrief[]
): Promise<void> {
    const { ctx, spawningContext, activeChapNum, activeSceneNum, spawnedBriefs } = spawnCtx;
    const auditFn = ctx.auditEntityNamesAndPlaces || domainAuditEntityNamesAndPlaces;
    const cascadeFn = ctx.applyCascadingNameReplacements || domainApplyCascadingNameReplacements;
    if (!briefs || briefs.length === 0) return;
    const currentStory = ctx.getStory();
    const updatedCast = [...asArray<CastMember & Record<string, unknown>>(currentStory.cast)];
    const newlySpawned: Array<CastMember & Record<string, unknown>> = [];
    const slopConfig = ctx.getSlopConfig();

    let spawnRenameMap: Record<string, string> = {};
    if (nameAuditMode(slopConfig) !== 'off') {
        try {
            const spawnAudit = auditFn({
                characters: briefs.map(
                    (b) => ({ id: b.id, name: b.name || b.id, role: b.role }) as CastMember
                ),
                existingCast: updatedCast,
                slopConfig,
                story: currentStory as Partial<Story>
            });
            if (!spawnAudit.valid && spawnAudit.violations.length > 0) {
                const existingNames = updatedCast
                    .map((c) => c.name)
                    .concat(briefs.map((b) => b.name || b.id || '').filter(Boolean));
                const res = await repairBannedEntitiesWithAI(ctx, {
                    violations: spawnAudit.violations,
                    existingNames,
                    storyContext: asString(currentStory.concept) || spawningContext || '',
                    story: currentStory
                });
                spawnRenameMap = res.renameMap || {};
            }
        } catch (spawnAuditErr) {
            console.warn('[spawnNewCharacters] Entity name audit warning:', spawnAuditErr);
        }
    }

    for (const rawBrief of briefs) {
        const rawName = rawBrief.name || rawBrief.id || '';
        const briefName = spawnRenameMap[rawName] || rawName;
        const brief: EscalationCharacterBrief =
            Object.keys(spawnRenameMap).length > 0
                ? {
                      ...rawBrief,
                      name: briefName,
                      role: cascadeFn(rawBrief.role || '', spawnRenameMap),
                      core_flaw: cascadeFn(rawBrief.core_flaw || '', spawnRenameMap),
                      core_desire: cascadeFn(rawBrief.core_desire || '', spawnRenameMap),
                      vocal_cadence: cascadeFn(rawBrief.vocal_cadence || '', spawnRenameMap)
                  }
                : rawBrief;
        if (!briefName) continue;
        const existing = updatedCast.find(
            (c) =>
                c.name.toLowerCase() === briefName.toLowerCase() ||
                (brief.id && c.id === brief.id)
        );
        if (existing) continue;

        const rawBriefCadence = cleanCharacterNameFromVoiceProfile(brief.vocal_cadence || '', [
            briefName
        ]);
        const validBriefCadence = isValidVoiceDesignProfile(rawBriefCadence)
            ? rawBriefCadence
            : synthesizeVoiceDesignProfile(
                  {
                      id: brief.id,
                      name: briefName,
                      role: brief.role,
                      core_flaw: brief.core_flaw,
                      core_desire: brief.core_desire
                  } as VoiceCastMember,
                  briefName,
                  { ...currentStory, cast: updatedCast } as AudioStoryLike
              );
        const splitRole = splitCharacterRole(brief.role || 'Minor Character');
        const newChar: CastMember & Record<string, unknown> = {
            id: brief.id || `C_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
            name: briefName,
            ...splitRole,
            summary:
                splitRole.summary ||
                `${briefName} (${splitRole.role || 'Supporting'}): driven by ${brief.core_desire || 'an immediate personal stake'}, guarded by ${brief.core_flaw || 'quiet caution'}.`,
            core_flaw: brief.core_flaw || 'Unspecified',
            core_desire: brief.core_desire || 'Unspecified',
            vocal_cadence: validBriefCadence,
            voice_seed: computeSpawnedCharacterVoiceSeed(briefName, currentStory),
            spawned_dynamically: true,
            details: {
                history: `Introduced dynamically in ${spawningContext || 'the narrative'}.`,
                goals: brief.core_desire || 'Quiet yearning yet to unfold',
                story_events: `Spawned during ${spawningContext || 'generation'}.`
            }
        };
        updatedCast.push(newChar);
        newlySpawned.push(newChar);
        spawnedBriefs.push(brief);
    }

    if (newlySpawned.length > 0) {
        const seqIdx = activeChapNum;
        const sceneIdx = activeSceneNum - 1;
        const spawnSceneKey = `${seqIdx}`;
        ctx.setStory((prev) => {
            const nextScenes = { ...asRecord(prev.scenes) };
            const sceneList = asArray<Record<string, unknown>>(nextScenes[spawnSceneKey]);
            if (sceneList[sceneIdx]) {
                const updatedList = [...sceneList];
                const scene = { ...updatedList[sceneIdx] };
                const castIds = asStringArray(scene.cast_ids);
                const charsPresent = asStringArray(scene.characters_present);
                for (const char of newlySpawned) {
                    if (char.id && !castIds.includes(char.id)) castIds.push(char.id);
                    if (!charsPresent.includes(char.name)) {
                        charsPresent.push(char.name);
                    }
                }
                scene.cast_ids = castIds;
                scene.characters_present = charsPresent;
                updatedList[sceneIdx] = scene;
                nextScenes[spawnSceneKey] = updatedList;
            }
            return { ...prev, cast: updatedCast, scenes: nextScenes };
        });
        currentStory.cast = updatedCast;
    }
}

/** Extracts new-character briefs from parsed data or the raw generator output. */
export function extractNewCharacterBriefs<TParsed>(
    parsedData: TParsed,
    genOutput: string
): EscalationCharacterBrief[] {
    let briefs: EscalationCharacterBrief[] = [];
    const parsedRec = asOptionalRecord(parsedData);
    if (parsedRec && Array.isArray(parsedRec.new_character_briefs)) {
        briefs = parsedRec.new_character_briefs as EscalationCharacterBrief[];
    } else if (
        genOutput.includes('<new_character_briefs>') ||
        genOutput.includes('new_character_briefs:')
    ) {
        const briefsBlock = extractTag(genOutput, 'new_character_briefs');
        if (briefsBlock) {
            const briefBlocks = extractTagList(briefsBlock, 'brief');
            briefs = briefBlocks.map((b) => ({
                id: extractTag(b, 'id') || undefined,
                name: decodeXmlEntities(extractTag(b, 'name') || ''),
                role: decodeXmlEntities(extractTag(b, 'role') || ''),
                core_flaw: decodeXmlEntities(extractTag(b, 'core_flaw') || ''),
                core_desire: decodeXmlEntities(extractTag(b, 'core_desire') || ''),
                vocal_cadence: decodeXmlEntities(extractTag(b, 'vocal_cadence') || '')
            }));
        }
    }
    return briefs;
}
