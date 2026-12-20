/**
 * @module pipeline/sceneBlueprintAudits
 * Post-planning verification pass: the upstream slop & place-name audit with
 * cascading rename repair.
 */

import {
    applyCascadingNameReplacements as domainApplyCascadingNameReplacements,
    auditEntityNamesAndPlaces as domainAuditEntityNamesAndPlaces,
    extractCandidatePlaceNames as domainExtractCandidatePlaceNames
} from '@/domain/slop';
import type { CastMember, SceneBlueprint, Story } from '@/types';
import {
    asArray,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { repairBannedEntitiesWithAI } from './continuityPipeline';

export interface SceneUpstreamPlaceAuditInput {
    ctx: PipelineRuntimeContext;
    newScenes: Array<SceneBlueprint & Record<string, unknown>>;
    storyToUse: PipelineStory;
    currentSeqNum: number;
    currentSequence: Record<string, unknown>;
}

export async function auditSceneUpstreamPlaceNames(
    input: SceneUpstreamPlaceAuditInput
): Promise<Array<SceneBlueprint & Record<string, unknown>>> {
    const { ctx, storyToUse, currentSeqNum, currentSequence } = input;
    let newScenes = input.newScenes;

    // Upstream Slop & Place Name Audit
    const slopConfig = ctx.getSlopConfig();
    if (
        newScenes.length > 0 &&
        slopConfig?.enableSlopAudit !== false &&
        slopConfig?.enableUpstreamNameAudit !== false
    ) {
        try {
            const liveAuditStory = ctx.getStory() || storyToUse;
            const activeCastForAudit = asArray<CastMember>(liveAuditStory.cast);
            const sceneTextBlob = newScenes
                .map(
                    (sc) =>
                        `${asString(sc.setting)}\n${asString(sc.title)}\n${asString(sc.scene_events)}`
                )
                .join('\n');
            const extractPlacesFn =
                ctx.extractCandidatePlaceNames || domainExtractCandidatePlaceNames;
            const auditFn = ctx.auditEntityNamesAndPlaces || domainAuditEntityNamesAndPlaces;
            const replaceFn =
                ctx.applyCascadingNameReplacements || domainApplyCascadingNameReplacements;

            const seqPlaceCandidates = extractPlacesFn(sceneTextBlob, activeCastForAudit);
            const seqPlaceAudit = auditFn({
                characters: [],
                places: seqPlaceCandidates,
                existingCast: activeCastForAudit,
                slopConfig,
                story: liveAuditStory as Partial<Story>
            });
            if (!seqPlaceAudit.valid && seqPlaceAudit.violations.length > 0) {
                const { renameMap } = await repairBannedEntitiesWithAI(ctx, {
                    violations: seqPlaceAudit.violations,
                    existingNames: activeCastForAudit
                        .map((c) => c.name)
                        .concat(seqPlaceCandidates),
                    storyContext: `${asString(liveAuditStory.concept)}\nSequence ${currentSeqNum}: ${asString(currentSequence.title)}`,
                    story: liveAuditStory
                });
                if (Object.keys(renameMap).length > 0) {
                    const cascadeVal = (v: unknown): unknown => {
                        if (typeof v === 'string') return replaceFn(v, renameMap);
                        if (Array.isArray(v)) {
                            return v.map((x) =>
                                typeof x === 'string' ? replaceFn(x, renameMap) : x
                            );
                        }
                        return v;
                    };
                    newScenes = newScenes.map((sc) => ({
                        ...sc,
                        title: cascadeVal(sc.title) as string,
                        setting: cascadeVal(sc.setting) as string,
                        description: cascadeVal(sc.description) as string,
                        scene_events: cascadeVal(sc.scene_events) as string,
                        objective: cascadeVal(sc.objective) as string,
                        goal: cascadeVal(sc.goal) as string,
                        surface_activity: cascadeVal(sc.surface_activity) as string,
                        the_hinge_moment: cascadeVal(sc.the_hinge_moment) as string,
                        exit_hook: cascadeVal(sc.exit_hook) as string,
                        characters_present: cascadeVal(sc.characters_present) as string[]
                    }));
                    ctx.showToast(
                        `Upstream Place Audit renamed: ${Object.keys(renameMap)
                            .map((k) => `${k} â†’ ${renameMap[k]}`)
                            .join(', ')}`,
                        'info'
                    );
                }
            }
        } catch (seqPlaceAuditErr) {
            console.warn('[generateScenes] Upstream place audit warning:', seqPlaceAuditErr);
        }
    }
    return newScenes;
}