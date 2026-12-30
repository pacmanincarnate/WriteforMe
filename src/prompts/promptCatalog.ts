/**
 * @module prompts/promptCatalog
 * What each editable prompt is called and what it does, in the order a story is made. The names of
 * steps, pages and settings are the ones the author sees elsewhere. The keys are the names in the
 * registry and are stored with an author's own text, so a key stays as it is.
 */

import { VIEW_LABELS } from '@/config/modelPresets';
import { pipelineStepTitle } from '@/config/pipelineSteps';
import { STORY_FORM_TITLE } from '@/config/storyForms';
import { WRITING_SETTING_TITLES } from '@/config/writingSettings';

export interface PromptCatalogGroup {
    title: string;
    /** Registry key, name, and one plain sentence on what it does for the story. */
    prompts: ReadonlyArray<readonly [key: string, label: string, description: string]>;
}

const step = (id: number): string => pipelineStepTitle(id) ?? '';

export const PROMPT_CATALOG: readonly PromptCatalogGroup[] = [
    {
        title: 'The idea',
        prompts: [
            ['worldBuilder', 'A new world', 'Builds a world from your pitch, one part at a time.'],
            [
                'loreSectionDistiller',
                'Long world notes, one part',
                'Sums up one part of notes that are too long to read at once.'
            ],
            [
                'loreGroupSynthesizer',
                'Long world notes, several parts',
                'Joins the summaries of several parts.'
            ],
            [
                'lorePrimerSynthesizer',
                step(7),
                'Writes the summary of the world that every later step reads.'
            ],
            [
                'conceptualDevelopment',
                `${step(1)}, shared rules`,
                'Holds for the voice, the cast and the opening world.'
            ],
            [
                'conceptDirectionTask',
                `${step(1)}, voice and premise`,
                'Sets the voice, genre, style, premise facts and central dilemma.'
            ],
            [
                'conceptEnsembleTask',
                `${step(1)}, cast`,
                'Creates the main characters and everyday supporting cast around the dilemma.'
            ],
            [
                'conceptWorldAndWebTask',
                `${step(1)}, world and ties`,
                'Grounds the opening world, maps character ties and seeds starting places.'
            ],
            ['storyFormChooser', STORY_FORM_TITLE, 'Picks the shape of the story when you leave it open.'],
            [
                'characterDevelopment',
                step(2),
                'Interviews a character to find their voice, history, wants and flaws.'
            ],
            [
                'storyArc',
                step(3),
                'Plans where the story starts and ends, who changes, and which threads run through it.'
            ],
            ['arcReview', step(4), 'Decides whether the arc holds together.']
        ]
    },
    {
        title: VIEW_LABELS.structure,
        prompts: [
            [
                'bookendsDestination',
                `${WRITING_SETTING_TITLES.bookends}, events`,
                'Fixes the last scene, the inciting incident and the midpoint before the acts are planned.'
            ],
            [
                'bookendsSpine',
                `${WRITING_SETTING_TITLES.bookends}, sequences`,
                'Fixes where each sequence starts and ends, from the ends of the story inward.'
            ],
            ['actAgent', step(5), 'Splits the story into acts with turning points.'],
            ['actReview', step(6), 'Decides whether each act is earned.'],
            ['sequenceAgent', step(9), 'Breaks an act into sequences.'],
            ['sequenceReview', step(10), 'Decides whether the sequences follow from each other.'],
            ['scenePlannerAgent', step(11), 'Plans the scenes of a sequence.'],
            ['sceneReview', step(12), 'Decides whether the scene plans are ready to be written.'],
            [
                'sceneFiller',
                'Scenes with only a title',
                `Plans the scenes you started on the ${VIEW_LABELS.board}.`
            ],
            [
                'surgicalEditorStructural',
                'Repairs to a plan',
                'Changes what a check found in the acts, the sequences or the scene plans, and nothing else.'
            ]
        ]
    },
    {
        title: 'Text',
        prompts: [
            [
                'continuityBridgeAgent',
                'Gaps between scenes',
                'Decides whether something is missing between one scene and the next.'
            ],
            [
                'bridgeSceneGeneratorAgent',
                'Added scene',
                'Plans a short scene that closes a gap between two others.'
            ],
            [
                'characterLines',
                WRITING_SETTING_TITLES.ownLines,
                'Asks a character what they want and would say, knowing only what they know.'
            ],
            ['writingAgent', step(18), 'Writes a scene from its plan.'],
            [
                'continuityAuditor',
                'Facts in a scene',
                'Compares a scene with who is where, who knows what and what has happened.'
            ],
            [
                'writingReview',
                step(19),
                'Compares a scene with its plan and the story so far, and decides whether it passes.'
            ],
            [
                'writingReviewRelaxed',
                `${step(19)}, third try`,
                'Looks only at facts and plot once a scene has been sent back twice.'
            ],
            [
                'surgicalEditorProse',
                'Repairs to a scene',
                'Changes what a check found in a scene, and nothing else.'
            ],
            [
                'styleAndSensoryPolish',
                WRITING_SETTING_TITLES.secondPass,
                'Smooths the rhythm and adds sensory detail.'
            ],
            [
                'surgicalEditorBannedWords',
                'Overused wording',
                'Rewrites the sentences that the slop audit found.'
            ],
            [
                'entityNameRepair',
                WRITING_SETTING_TITLES.stockNames,
                'Replaces the ones that AI models overuse.'
            ],
            [
                'deadCheck',
                WRITING_SETTING_TITLES.deadCharacters,
                'Rewrites the sentences that have a dead character act or speak.'
            ],
            [
                'secretLeakJudge',
                WRITING_SETTING_TITLES.secrets,
                'Looks for a secret told before its planned reveal.'
            ],
            [
                'secretBlindCheck',
                'Secrets, second reading',
                'Reads the passage without knowing the secret, to make sure of a find.'
            ],
            ['secretRedaction', 'Secrets, repair', 'Rewrites only the sentences that tell the secret.'],
            [
                'rsiPrompt',
                'A fact for an earlier scene',
                'Works a fact that a later scene needs into one that is already written.'
            ],
            [
                'surgicalProseEditor',
                'Edits to a written scene',
                'Makes the change you asked for and leaves every other sentence as it is.'
            ],
            ['passageRewrite', 'Rewrite of a passage', 'Rewrites only the words you selected.']
        ]
    },
    {
        title: VIEW_LABELS.inspector,
        prompts: [
            [
                'postSceneMemorySystem',
                'Notes on a scene, shared rules',
                'Holds for the notes on people and for those on the world.'
            ],
            [
                'postSceneNarrativeTask',
                'Notes on a scene, people',
                'What happened, who changed, and who knows and feels what.'
            ],
            [
                'postSceneWorldTask',
                'Notes on a scene, world',
                'Places, objects, who has them, and new facts.'
            ],
            [
                'canonCollisionClassifier',
                'Facts that conflict',
                'Decides whether a new fact repeats, refines or contradicts one you have.'
            ],
            [
                'epistemicConsolidationAgent',
                'What a character believes',
                'Changes a belief when the character learns something new.'
            ],
            [
                'castEventsDigestAgent',
                'What a character has been through',
                'Keeps the record of one character short.'
            ],
            ['sequenceCompressorAgent', 'The story so far, one sequence', 'Sums up a finished sequence.'],
            ['actCompressorAgent', 'The story so far, one act', 'Sums up a finished act.']
        ]
    },
    {
        title: VIEW_LABELS.directive,
        prompts: [
            [
                'directiveScoper',
                'Scenes to read first',
                'Picks the scenes that have to be read before a change is planned.'
            ],
            ['directivePlanner', 'Plan of a change', 'Finds the smallest change that does what you ask.'],
            [
                'directiveConsistencyReview',
                'Check of a change',
                'Compares the changed scenes with each other.'
            ]
        ]
    },
    {
        title: VIEW_LABELS.editorial,
        prompts: [
            [
                'voiceDnaExtractorAgent',
                'The voice of the book',
                'Describes how the book sounds, from its strongest paragraphs.'
            ],
            ['blindReaderAgent', 'First-time reader', 'Reads the story cold, a few paragraphs at a time.'],
            [
                'intentExecutionComparatorAgent',
                'Plan and effect',
                'Compares what a scene was meant to do with what a first-time reader got from it.'
            ],
            [
                'editorialTribunalAgent',
                'Verdict on a weak passage',
                'Decides whether a weak passage is a fault or meant that way.'
            ],
            ['macroStructuralArchitectAgent', 'Edits across scenes', 'Repairs causes, clues and payoffs.'],
            ['mesoSceneSurgeonAgent', 'Edits within a scene', 'Repairs turns, dialogue and facts.'],
            ['microLineStylistAgent', 'Edits to a line', 'Repairs echoes, filter words and rhythm.'],
            ['patchArbiterAgent', 'Verdict on an edit', 'Decides whether an edit is kept.']
        ]
    },
    {
        title: step(22),
        prompts: [
            [
                'performanceTagger',
                'Who speaks each line',
                'Finds the speaker and the tone of each line, for a reading with several voices.'
            ],
            [
                'audioDramaWritingModifier',
                'Audio drama, writing',
                'Writes a scene as a script for several voices.'
            ],
            ['audioDramaWritingReview', 'Audio drama, check', 'Decides whether a script passes.'],
            [
                'audioDramaSurgicalEditorProse',
                'Audio drama, repairs',
                'Changes what the check found in a script.'
            ],
            [
                'audioDramaVoiceDirectorSurgical',
                'Audio drama, direction',
                'Adds how a line is spoken where the script does not say.'
            ]
        ]
    },
    {
        title: 'Series and serials',
        prompts: [
            [
                'seriesArchitect',
                'Plan of a series',
                'Plans the question the series answers and the part of each book.'
            ],
            [
                'contractAuditor',
                'End of a book',
                'Checks that a book closes, and leaves open, what the plan of the series says.'
            ],
            ['bookRecap', 'Recap of a book', 'Sums up a finished book for the next one.'],
            [
                'serialEpisodePlanner',
                'Episodes in the scene plans',
                'Says how to use the plan of an episode.'
            ],
            ['serialEpisodeWriter', 'Episodes in the text', 'Says what a scene owes its episode.'],
            [
                'serialContinuity',
                'Threads of a serial',
                'Notes which threads a scene put on hold or kept warm.'
            ]
        ]
    }
];
