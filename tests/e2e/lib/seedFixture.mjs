export const EXPECTED_LEGACY_PROMPT_KEYS = [
    'scenePlannerAgent', 'conceptualDevelopment', 'characterDevelopment', 'storyArc', 'arcReview',
    'actAgent', 'actReview', 'storySoFarAgent', 'continuityBridgeAgent', 'bridgeSceneGeneratorAgent',
    'actCompressorAgent', 'sequenceAgent', 'sequenceReview', 'sceneRosterAgent', 'sceneRosterReview',
    'sceneExpanderAgent', 'sceneExpanderReview', 'directiveScoper', 'directivePlanner',
    'directiveConsistencyReview', 'surgicalEditorProse', 'audioDramaSurgicalEditorProse',
    'audioDramaVoiceDirectorSurgical', 'surgicalEditorStructural', 'surgicalEditorSceneExpansion',
    'surgicalEditorBannedWords', 'entityNameRepair', 'surgicalProseEditor', 'surgicalMRUChoreographer',
    'writingAgent', 'styleAndSensoryPolish', 'continuityAuditor', 'writingReview', 'writingReviewRelaxed',
    'audioDramaWritingModifier', 'audioDramaWritingReview', 'rsiPrompt', 'epistemicConsolidationAgent',
    'archivist', 'loreExtraction', 'loreSectionDistiller', 'loreGroupSynthesizer',
    'lorePrimerSynthesizer', 'loreDistiller', 'voiceDnaExtractorAgent', 'blindReaderAgent',
    'intentExecutionComparatorAgent', 'editorialInvestigatorAgent', 'editorialTribunalAgent',
    'macroStructuralArchitectAgent', 'mesoSceneSurgeonAgent', 'microLineStylistAgent', 'patchArbiterAgent',
    'writing', 'characterDeveloper', 'storyArcPlanner', 'actDivisionPlanner', 'sequencePlanner', 'sceneRosterPlanner'
];

export const EXPECTED_MODERN_PROMPT_KEYS = [
    ...EXPECTED_LEGACY_PROMPT_KEYS.filter((k) => k !== 'archivist' && k !== 'loreExtraction'),
    'postSceneMemorySystem', 'postSceneNarrativeTask', 'postSceneWorldTask', 'canonCollisionClassifier'
];

export const EXPECTED_PROMPT_KEYS = EXPECTED_MODERN_PROMPT_KEYS;

export function buildSeedFixtureScript() {
    return `(async () => {
        const storyId = 'golden_story_1';
        const story = {
            id: storyId,
            title: 'The Salt Clock',
            book_type: 'novel',
            writing_mode: 'novel',
            genre: 'Literary Mystery',
            tone: 'Atmospheric',
            concept: 'A coastal archivist uncovers forged tide ledgers that hide a vanished lighthouse keeper.',
            logline: 'When a tide ledger falsifies twenty winters of storms, an archivist races the rising sea to expose a town secret.',
            world_primer: 'Oakhaven is a fog-bound harbor town governed by the Tide Registry, where brass salt-clocks measure harbour dues.',
            story_so_far: 'Maren checked the winter ledgers and found three missing weeks.',
            style: {
                genre: 'Literary Mystery',
                mood: 'Tense and brine-soaked',
                writing_guide: 'Close third person limited, sensory maritime detail.'
            },
            cast: [
                {
                    id: 'char_maren',
                    name: 'Maren Vance',
                    role: 'Protagonist',
                    core_flaw: 'Refuses help until crises spiral',
                    core_desire: 'Prove her father did not wreck the beacon',
                    vocal_cadence: 'A steady, measured female alto with crisp consonants and a deliberate, unhurried pace.',
                    details: { history: 'Harbor archivist.', deep_profile: 'I keep ledgers because numbers do not drown.' }
                },
                {
                    id: 'char_tomas',
                    name: 'Tomas Kell',
                    role: 'Harbormaster',
                    core_flaw: 'Protects civic order above truth',
                    core_desire: 'Keep the shipping charter intact',
                    vocal_cadence: 'A weathered, low male baritone with a slow cadence and dry coastal inflection.',
                    details: { history: 'Former pilot.', deep_profile: 'A town survives on what it agrees not to ask.' }
                }
            ],
            acts: [
                { number: 1, title: 'Act I: Salt & Ink', description: 'Maren discovers the altered tide ledger and confronts the harbormaster over the winter storm logs.' },
                { number: 2, title: 'Act II: Low Tide', description: 'Investigating the decommissioned lighthouse reveals hidden cargo manifests and sealed brass canisters.' },
                { number: 3, title: 'Act III: The Beacon', description: 'During the equinox gale, Maren restores the beacon log and exposes the shipping syndicate.' }
            ],
            sequences: [
                { number: 1, parent_act: 1, title: 'The Forged Ledger', dramatic_question: 'Who erased the storm entries?', function: 'Status Quo & Inciting Discovery' },
                { number: 2, parent_act: 1, title: 'Locked Wharf', dramatic_question: 'Can Maren reach the boathouse?', function: 'First Threshold' }
            ],
            scenes: {
                '0': [
                    {
                        id: '1.1',
                        number: '1.1',
                        title: 'The Salt-Stained Page',
                        scene_type: 'PROACTIVE',
                        pov_character: 'Maren Vance',
                        characters_present: ['Maren Vance', 'Tomas Kell'],
                        location: 'Tide Registry',
                        goal: 'Inspect the 1918 ledger before Tomas locks the vault.',
                        conflict: 'Tomas arrives early to inventory the shelves.',
                        outcome: 'Maren copies the smudged column in secret.',
                        value_shift: { start_state: 'Uncertain suspicion', end_state: 'Proof of forgery' },
                        synopsis: 'Maren checks the archive under candlelight and spots fresh iron-gall ink over faded salt rings.'
                    }
                ],
                '1': [
                    {
                        id: '2.1',
                        number: '2.1',
                        title: 'Lantern at Pier Four',
                        scene_type: 'REACTIVE',
                        pov_character: 'Maren Vance',
                        characters_present: ['Maren Vance'],
                        location: 'Pier Four',
                        goal: 'Decode the copied figures.',
                        conflict: 'Gale winds threaten the pier.',
                        outcome: 'Identifies the lighthouse coordinates.',
                        value_shift: { start_state: 'Proof of forgery', end_state: 'Target location' },
                        synopsis: 'Maren compares the forged figures against the harbor depth chart.'
                    }
                ]
            },
            beats: {
                '0-0': [
                    { id: 'b1', beat_type: 'ACTION', initiator: 'Maren Vance', action: 'Maren tilts the salt-stained ledger toward the tallow lamp.', reaction: 'Tomas pauses at the archive threshold, keys jingling.' }
                ]
            },
            prose: {
                '0-0': {
                    final: 'Maren tilted the damp ledger toward the lamp until the iron-gall ink caught the amber flame. Across the margin, someone had scraped away the December storm tally with a penknife and written calmer numbers in its place.\\n\\n"You are working past curfew, Miss Vance," Tomas said from the doorway, brass keys clicking against his palm.\\n\\n"The salt air warps the bindings," Maren replied, shutting the clasp before he could cross the flagstones.',
                    draft: ''
                }
            },
            lore: [
                {
                    topic: 'Tide Registry Vault',
                    detail: 'A limestone cellar beneath the customs house holding two centuries of harbor logs and brass salt-clocks.',
                    valid_from_act: 1,
                    valid_from_scene: 1,
                    related_to: ['Oakhaven'],
                    description: 'World Bible Setting'
                },
                {
                    topic: 'Brass Salt-Clock',
                    detail: 'A tidal chronometer calibrated with brine weights to track shipping tolls during heavy fog.',
                    valid_from_act: 1,
                    valid_from_scene: 1,
                    related_to: ['Tide Registry Vault'],
                    description: 'Imported Lore Segment'
                }
            ],
            relationships: [
                { char_a: 'Maren Vance', char_b: 'Tomas Kell', type: 'Wary Antagonism', tension: 'High', dynamic: 'Archivist vs. Civic Gatekeeper' }
            ],
            secret_vault: [],
            epistemic_graph: null,
            timestamp: Date.now()
        };

        await window.storyStore.saveStory(storyId, story);
        await window.logStore.saveLogs(storyId, [{
            id: 'golden_log_1',
            timestamp: Date.now(),
            name: 'Writing Agent',
            model: 'golden-mock-model',
            prompt: 'Write Scene 1.1',
            response: 'Maren tilted the damp ledger...'
        }]);
        localStorage.setItem('ellipsisprose_active_story_id', storyId);
        localStorage.setItem('gemini_api_key', 'AIzaGoldenTestKey12345');
        localStorage.setItem('ellipsisprose_theme', 'light');
        localStorage.setItem('ellipsisprose_slop_config_v1', JSON.stringify(window.normalizeSlopConfig(null, ['ozone_test'])));
        return { ok: true, storyId };
    })()`;
}
