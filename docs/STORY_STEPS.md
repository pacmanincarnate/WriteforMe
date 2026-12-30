# The steps of a story

Everything a model is asked to do for a story belongs to one step. Live Progress lists them under **All steps** in the order they run, marks the one that runs now and opens the last call of each. The check of what a step made is part of that step there, and has a number and a name of its own. The Author's Log names the step or the check of every call.

A step has a number that is stored with each logged call. A step keeps its number; a new one gets the next free number, and the number of a step that is gone (8, 13, 14, 17) is not used again.

| Step | Name | Code |
| --- | --- | --- |
| 7 | World notes | `src/pipeline/loreDistillation.ts`, `worldPrimerCompiler.ts`, `worldBuilderPipeline.ts` |
| 1 | Concept | `src/pipeline/initStory.ts`, `initStoryConceptPrompt.ts`; for a next book `seriesPipeline.ts` |
| 23 | Story form | `src/pipeline/storyFormChoice.ts` |
| 2 | Interviews | `src/pipeline/initStoryInterviews.ts` |
| 3 | Story arc | `src/pipeline/storyArcGenerator.ts` |
| 4 | Story arc check | `src/pipeline/escalationReviewGate.ts` |
| 5 | Acts | `src/pipeline/actPlannerTier.ts`, `bookendPipeline.ts` |
| 6 | Act check | `src/pipeline/escalationReviewGate.ts` |
| 9 | Sequences | `src/pipeline/sequencePlanning.ts`, `bookendPipeline.ts` |
| 10 | Sequence check | `src/pipeline/escalationReviewGate.ts` |
| 11 | Scene plans | `src/pipeline/sceneBlueprints.ts`, `sceneFill.ts` |
| 12 | Scene plan check | `src/pipeline/escalationReviewGate.ts`, `sceneBlueprintAudits.ts` |
| 18 | Writing | `src/pipeline/prosePipeline.ts`, `proseDraftingStep.ts`, `characterLinesPipeline.ts`, `passageRewritePipeline.ts` |
| 19 | Text check | `src/pipeline/prosePostWriteAudits.ts`, `proseQualityPasses.ts`, `secretLeak.ts`, `deadCheck.ts` |
| 20 | Memory | `src/pipeline/postSceneExtraction.ts`, `postSceneCommit.ts`, `storySoFarCompression.ts`, `castDigest.ts` |
| 21 | Polish | `src/pipeline/editorialHarnessRunner.ts` |
| 25 | Change | `src/pipeline/directivePlanner.ts`, `directiveExecutor.ts`, `directiveReview.ts` |
| 26 | Pictures | `src/hooks/useCoverAndPortraitImages.ts`, `useSceneImages.ts` |
| 22 | Audio | `src/hooks/useAudioProduction.ts`, `src/pipeline/performanceSheetPipeline.ts`, `voiceDirector.ts` |

The names, the sentence under each and the groups are in `src/config/pipelineSteps.ts`. `mapLogNameToStepId` finds the step of a call by the name it is logged under. A call that supports a step and has no entry there stays under the step that is running.

When you add a call, add its name to `STEP_OF_CALL` and to the table in `tests/unit/pipeline-steps.test.ts`, which also checks this page.
