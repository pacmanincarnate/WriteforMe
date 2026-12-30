/**
 * A story whose every name is as long as a real model writes them on a bad day: act titles that
 * list three events, double-barrelled character names, one name that is a single unbreakable
 * word. The overflow audit (tests/e2e/overflow_audit.mjs) loads it and checks that nothing rolls
 * off the page. Add a field here when a new screen shows a new kind of name.
 */

export const LONG_STORY_ID = 'overflow_audit_story';

/** A real surname with no place to break: the hardest case for any fixed-width box. */
const UNBREAKABLE = 'Wolfeschlegelsteinhausenbergerdorff';

const CAST = [
    {
        id: 'char_long_1',
        name: 'Seraphina Montgomery-Fitzwilliam the Younger of Ashbourne',
        role: 'Reluctant Protagonist and Unreliable Narrator of the Whole Affair',
        corner_role: 'protagonist'
    },
    {
        id: 'char_long_2',
        name: `Hubert ${UNBREAKABLE}`,
        role: 'Antagonist',
        corner_role: 'antagonist'
    },
    {
        id: 'char_long_3',
        name: 'Dr. Evangeline Castellanos-Okonkwo-Lindqvist',
        role: 'Estranged Mentor, Former Business Partner and Occasional Confidante',
        corner_role: 'ally'
    },
    {
        id: 'char_long_4',
        name: 'Bartholomew "Three Fingers" Abernathy-Rosencrantz',
        role: 'Comic Relief',
        corner_role: 'ally'
    },
    {
        id: 'char_long_5',
        name: 'The Honourable Mrs. Constance Featherstonehaugh-Cholmondeley',
        role: 'Matriarch Who Holds the Deed to the House and Everyone in It',
        corner_role: 'mentor'
    },
    { id: 'char_long_6', name: 'Jo', role: 'Friend', corner_role: 'ally' }
].map((member) => ({
    ...member,
    core_flaw:
        'Cannot leave a room without having the last word, even when the last word costs the friendship, the inheritance and the evening',
    core_desire:
        'To be told, once and by someone who means it, that the drawer on the table was never theirs to open in the first place',
    vocal_cadence:
        'A low, unhurried contralto that speeds up only when cornered, with clipped consonants and a habit of trailing off before the verb.',
    details: {
        history:
            'Raised between two households that did not speak to each other, and learned early to carry messages that were never quite what was said.',
        deep_profile:
            'I keep the receipts because nobody else in this family will admit that anything was ever bought.'
    }
}));

/** Every kind of entry a plan can hold, with names that do not fit on a line. */
const SHARED_PLAN = {
    setups_and_payoffs: [
        {
            kind: 'plant',
            target_id: 'secret_long_1',
            detail: 'The key hangs on the wrong hook, and Seraphina straightens it without a word.',
            benign_cover: `Hubert is known to put things back where ${UNBREAKABLE} left them.`
        },
        { kind: 'payoff', target_id: 'T1', detail: 'The hook is empty.', expectation_vs_reality: UNBREAKABLE }
    ],
    relationship_shifts: [
        { from: CAST[0].name, to: CAST[1].name, target_dynamic: 'Polite, and no longer friends.', catalyst: 'The laugh at the wrong moment.' }
    ]
};
const THREADS = [
    { id: 'T1', name: 'The letter in the drawer that nobody in this house has ever admitted to opening' },
    { id: 'T2', name: UNBREAKABLE }
];
const ACT_PLAN = {
    ...SHARED_PLAN,
    opposition_and_counterpressure: 'The rest of the house goes on as if nothing had been found.',
    world_building_developments: 'The clocks go back, and the crescent is dark before anyone is home.',
    knots: [{ threads_involved: 'T1, T2', collision: 'Asking about one means asking about the other.', irreversible_cost: 'The Friday table.' }],
    act_end_handoff: {
        point_of_no_return: 'She puts the letter where he will find it.',
        thread_positions: [{ thread_id: 'T1', state: 'Known to two of them.' }, { thread_id: 'T2', state: UNBREAKABLE }]
    }
};
const SEQUENCE_PLAN = {
    ...SHARED_PLAN,
    canonical_locations: ['The back sitting room of the house on Featherstonehaugh Crescent', UNBREAKABLE],
    opposition_move: 'Hubert asks the neighbours to supper, so that nothing can be said.',
    thread_storylines: [
        { thread_id: 'T1', storyline_advancement: 'The drawer is locked again.', weaving_interaction: 'It costs her the one ally she had in the house.' },
        { thread_id: 'T9', storyline_advancement: 'Nobody has asked about it since.', weaving_interaction: '' }
    ]
};

const ACTS = [
    'Act 1: The Couch, the Glass, and the Walnut Table',
    'Act 2: Everybody Knew, the Sober Sunday, and the October Friday',
    'Act 3: The Drawer on the Table, the Glass Comes Back, the Email Stays Open',
    'Act 4: What the Neighbours Heard Through the Wall and Chose Not to Repeat at the Funeral',
    `Act 5: ${UNBREAKABLE} and the Long Drive Home`
].map((title, idx) => ({
    number: idx + 1,
    title,
    description:
        'The household rearranges itself around a thing nobody will name, and each small courtesy becomes a way of not asking the question that would end the arrangement.',
    act_mandate:
        'Close every door that the previous act left open, and open exactly one that cannot be closed again.',
    ...ACT_PLAN
}));

const SEQUENCE_TITLES = [
    'The Morning After the Party Nobody Admits to Having Thrown',
    'Inventory of the Sideboard, Conducted in Silence by Two People Who Are Not Speaking',
    `The ${UNBREAKABLE} Letter`,
    'A Sober Sunday',
    'Everybody Knew, and Everybody Had a Different Version of What It Was They Knew',
    'The October Friday on Which the Email Was Finally Opened and Not Answered',
    'The Glass Comes Back',
    'What Was in the Drawer All Along, and Who Put It There'
];

/** A pass of Polish with one of each outcome, and everything it stores beside them. */
function buildPolish() {
    const edit = (id, sceneId, status, summary, more = {}) => ({
        transactionId: id,
        sceneId,
        startAnchor: `${sceneId}:p${id.length}`,
        status,
        verbatimOriginal: PROSE_PARAGRAPH,
        tickets: [{ dossierId: `d_${id}`, category: 'FORBIDDEN_SLOP_PHRASE', summary }],
        ...more
    });
    const PASS = {
        verdict: 'VETOED_FALSE_POSITIVE',
        isArgued: true,
        prosecutorArgument: 'The reader has met this gesture four times since the party and no longer sees it.',
        defenseArgument: `The repetition is the point: ${CAST[0].name} does it whenever she lies.`,
        judicialRationale: 'The gesture is a tell the later scenes depend on, so it stays exactly as it is.'
    };
    return {
        lastRunAt: '2026-12-24T15:12:00.000Z',
        customConstitutionOverrides: [
            { rule_type: 'ALLOW_PHRASE', pattern: 'the drawer that nobody in this house has ever admitted to opening' },
            { rule_type: 'EXEMPT_SCENE', pattern: 'sc_0_1' }
        ],
        editPlan: {
            waves: [
                {
                    transactions: [
                        edit('a', 'sc_0_0', 'COMMITTED', `Does not sound like ${CAST[0].name}`, {
                            beforeSpan: PROSE_PARAGRAPH,
                            afterSpan: PROSE_PARAGRAPH.replace(/\. /, `, and ${UNBREAKABLE} said nothing. `)
                        }),
                        edit('ab', 'sc_0_0', 'PENDING', 'Stock wording: “a silence that said more than words ever could”'),
                        edit('abc', 'sc_0_1', 'PENDING', 'Repeated word: “drawer”'),
                        edit('abcd', 'sc_0_1', 'ROLLED_BACK', `Same body reaction again: ${UNBREAKABLE}`, {
                            gateResults: [{ gate: 'Gate 2', passed: false }]
                        })
                    ]
                }
            ]
        },
        tribunalResult: {
            tribunalCases: [
                { ...PASS, dossierId: 'd_a', verdict: 'APPROVED_FOR_COMPILATION' },
                {
                    ...PASS,
                    dossierId: 'd_left',
                    ticket: { sceneId: 'sc_0_0', summary: 'The place drops out of view', verbatimOriginal: PROSE_PARAGRAPH }
                }
            ]
        },
        fullTelemetry: {
            sceneTelemetryMap: {
                sc_0_0: { sentenceLengthCV: 0.1, filterWordDensityPer1k: 9, lexicalEchoes: [1, 2], whiteRoomSpans: [1], hardSlopViolations: [1] }
            }
        },
        layer0Map: {
            sc_0_0: {
                takeawaySummary: `${CAST[0].name} knows who opened the drawer, and would rather the whole house suspected her than say so.`,
                memoryTraces: [
                    { id: 't1', label: 'The email that at least two people have read', evaporated: true, wordsSinceLastReinforcement: 14250 }
                ]
            }
        },
        voiceDna: {
            syntacticCadence: { meanWords: 14.2 },
            perceptualProfile: { dialogueRatio: 0.31 },
            signatureLexicon: [{ lemma: 'drawer', count: 9 }, UNBREAKABLE, 'walnut'],
            exemplars: [{ verbatimText: PROSE_PARAGRAPH }]
        }
    };
}

/** A sequence brief the way the arc builder writes it: five labelled paragraphs in one list. */
const SEQUENCE_BRIEF = [
    '- **THEMATIC & STRUCTURAL FUNCTION:** This sequence establishes the household\'s courtesy as both real and a decision made alone. Nobody asks about the table because asking would end the arrangement, and the glass already back on the draining board shows the habit being practised in return.',
    '  - **DRAMATIC ARC & PACING CURVES:** The Friday breathes as a micro-arc of normalcy. The post is stacked in its spot, the ten o\'clock call is kept brief and offstage, and the light moves across the walnut into evening before anyone speaks. Then one laugh lands at the wrong moment and the evening turns fast, clumsy and real until a door shuts on it.',
    '  - **THREAD PROGRESSION & CONVERGENCE:** The opened drawer collides with the founding image of the glass. A third thread is seeded through the television bleeding through the thin wall. Each thread raises the cost of the others: the drink loosens the question, the wall overhears the aftermath.',
    '  - **CHARACTER & PSYCHOLOGICAL JOURNEY:** Seraphina is funny, generous and organised around not wanting out loud. Hubert appears only through behaviour. He moves first, then honours the refusal with no pursuit, and his door stays open a long time.',
    '  - **ANTICIPATED ISSUES & CRITICAL CONSTRAINTS:** Write in close third person and never narrate Hubert\'s interior. Do not rush the status quo into two paragraphs; the question must interrupt a fully lived Friday. Keep the house on the crescent to a single object-tied flicker.'
].join('\n');

const SEQUENCES = SEQUENCE_TITLES.map((title, idx) => ({
    number: idx + 1,
    parent_act: Math.min(ACTS.length, Math.floor(idx / 2) + 1),
    title,
    dramatic_question:
        'Will anyone in the house say out loud what was found, or will they go on setting the table around it for another season?',
    function: 'Escalating Complication with a False Resolution and a Reversal',
    sequence_function: 'Status Quo, Setup and the First Refusal of the Call',
    tactical_question:
        'Can Seraphina get through one more ordinary Friday at the walnut table without asking who moved it, and when the silence finally breaks, will she take the answer she is given?',
    four_corner_movement:
        'Challenger friction: Hubert moves first, making the question undeniable. Honest Mirror: the glass on the draining board reflects the habit back at her, unnamed.',
    description: SEQUENCE_BRIEF,
    ...SEQUENCE_PLAN
}));

const SCENE_TITLES = [
    'In Which the Walnut Table Is Moved Four Inches to the Left and Nobody Mentions It',
    'The Glass on the Draining Board, Still Warm',
    `A Telephone Call from ${UNBREAKABLE}`
];

function buildScenes() {
    const scenes = {};
    SEQUENCES.forEach((seq, seqIdx) => {
        scenes[String(seqIdx)] = SCENE_TITLES.map((title, sceneIdx) => ({
            id: `${seq.number}.${sceneIdx + 1}`,
            number: `${seq.number}.${sceneIdx + 1}`,
            title,
            scene_type: sceneIdx % 2 ? 'REACTIVE' : 'PROACTIVE',
            pov_character: CAST[sceneIdx % CAST.length].name,
            characters_present: CAST.slice(0, 4).map((c) => c.name),
            location:
                'The back sitting room of the house on Featherstonehaugh Crescent, late afternoon, curtains half drawn',
            goal: 'Get the drawer open before the others come back from the station, without leaving a mark on the lock.',
            conflict:
                'The key is in the pocket of the one person who has decided, today of all days, not to leave the room.',
            outcome: 'The drawer stays shut, but everyone now knows who wanted it open.',
            value_shift: {
                start_state: 'A fragile and carefully maintained politeness',
                end_state: 'Open suspicion that nobody is yet willing to act upon'
            },
            synopsis:
                'Seraphina circles the table while Hubert reads the same page of the newspaper for an hour; the glass is refilled twice and never touched.'
        }));
    });
    return scenes;
}

const PROSE_PARAGRAPH =
    'The table had been moved. Not far, four inches perhaps, enough that the afternoon light fell across the drawer and not beside it. Seraphina stood in the doorway with her coat still on and counted the chairs.\n\n"You are back early," Hubert said, without lowering the paper.\n\n"The train was on time for once."\n\nHe turned a page he had not read. On the draining board, through the open kitchen door, a single glass stood upside down, and the water under its rim had not yet dried.';

function buildProse() {
    const prose = {};
    for (let seqIdx = 0; seqIdx < 3; seqIdx += 1) {
        for (let sceneIdx = 0; sceneIdx < SCENE_TITLES.length; sceneIdx += 1) {
            prose[`${seqIdx}-${sceneIdx}`] = {
                final: Array(4).fill(PROSE_PARAGRAPH).join('\n\n'),
                draft: ''
            };
        }
    }
    return prose;
}

const LORE = [
    'The House on Featherstonehaugh Crescent and Its Several Previous Owners',
    `The ${UNBREAKABLE} Trust`,
    'The Walnut Table',
    'Standing Arrangements Regarding the Sideboard, the Decanters and the Key to Both'
].map((topic, idx) => ({
    id: `lore_long_${idx + 1}`,
    topic,
    detail: 'Bought at auction the year the first marriage ended, and never once polished by the same person twice. The drawer sticks in damp weather, which everyone in the family uses as an excuse.',
    valid_from_act: 1,
    valid_from_scene: 1,
    related_to: [
        'The House on Featherstonehaugh Crescent and Its Several Previous Owners',
        'Seraphina Montgomery-Fitzwilliam the Younger of Ashbourne'
    ],
    description: 'World Bible Setting',
    docTitle: 'A Complete and Unabridged History of the Family, Compiled Against Its Wishes.docx',
    sectionTitle: 'Chapter the Fourteenth, Concerning Furniture and Its Movements'
}));

function buildRelationships() {
    const relationships = {};
    for (const from of CAST) {
        for (const to of CAST) {
            if (from === to) continue;
            relationships[`${from.name}->${to.name}`] = {
                from: from.name,
                to: to.name,
                type: 'Wary Mutual Dependence Disguised as Long-Standing Affection',
                tension: 'High',
                dynamic:
                    'Each keeps a ledger of the other\'s kindnesses and consults it before every conversation',
                current:
                    'Speaking only through the housekeeper, and only about the weather and the trains',
                hidden_tension:
                    'One of them has read the email and the other does not know which one',
                trust_level: 3,
                history: [
                    {
                        chapter: '1.1',
                        change: 'Stopped using first names after the business with the walnut table'
                    }
                ]
            };
        }
    }
    return relationships;
}

function buildEpistemicGraph() {
    const entities = {};
    for (const member of CAST) {
        entities[member.id] = {
            id: member.id,
            name: member.name,
            type: 'character',
            role: member.role,
            status: 'active',
            attributes: {}
        };
    }
    const claims = [
        'The drawer on the walnut table has been opened at least once since the funeral, by someone who knew where the second key was kept',
        `${UNBREAKABLE} never signed the trust deed`,
        'The glass was hers'
    ];
    const propositions = {};
    const holds_belief_edges = [];
    claims.forEach((claim_text, idx) => {
        const id = `prop_long_${idx + 1}`;
        propositions[id] = {
            id,
            subject_id: CAST[0].id,
            predicate: 'OPENED_THE_DRAWER_WITHOUT_TELLING_ANYONE',
            object_id: CAST[1].id,
            claim_text,
            benign_behavioral_tell: 'Straightens the table runner whenever the drawer is mentioned',
            benign_cover_interpretation: 'She has always been particular about the linen',
            objective_truth: 'TRUE',
            world_valid_from_scene: '1.1',
            world_valid_to_scene: null,
            activation_context: [],
            tell_seeded_scenes: []
        };
        CAST.slice(0, 4).forEach((member, holderIdx) => {
            holds_belief_edges.push({
                id: `belief_long_${idx + 1}_${holderIdx + 1}`,
                holder_id: member.id,
                proposition_id: id,
                stance: holderIdx % 2 ? 'SUSPECTS' : 'BELIEVES',
                confidence: 0.8,
                source_type: 'overheard_through_the_wall',
                source_agent_id: null,
                acquired_at_scene: '1.2',
                invalidated_at_scene: null,
                emotional_charge: 0.6
            });
        });
    });
    return {
        version: 1,
        entities,
        propositions,
        holds_belief_edges,
        second_order_edges: [],
        cascade_log: []
    };
}

export function buildLongStory() {
    return {
        id: LONG_STORY_ID,
        title: 'The Drawer on the Walnut Table, or, A Complete Account of What Everybody Knew and Nobody Said',
        book_type: 'novel',
        writing_mode: 'novel',
        genre: 'Literary Domestic Suspense with Elements of Black Comedy',
        tone: 'Dry, claustrophobic and unexpectedly tender',
        concept:
            'Four adults share a house and a secret none of them will name; over one autumn the furniture moves, a glass keeps reappearing, and an unanswered email sits open on a shared computer.',
        logline:
            'When a locked drawer is found open the morning after a party nobody admits to throwing, a family of careful liars must decide which is worse: finding out who opened it, or admitting they all already know.',
        world_primer:
            'A tall, narrow house on Featherstonehaugh Crescent in a commuter town where the last train leaves at 23:04 and everyone knows who was on it.',
        story_so_far:
            'The table has been moved, the glass has come back twice, and the email has been read by at least two people who have not replied.',
        author_note: 'Keep the drawer shut until Act 4.',
        style: {
            genre: 'Literary Domestic Suspense with Elements of Black Comedy',
            mood: 'Polite on the surface, airless underneath, with long silences that do the work of dialogue',
            writing_guide:
                'Close third person, past tense. Short declarative sentences in dialogue scenes; longer, comma-spliced ones when a character is alone.'
        },
        cast: CAST,
        acts: ACTS,
        threads: THREADS,
        sequences: SEQUENCES,
        scenes: buildScenes(),
        beats: {
            '0-0': [
                {
                    id: 'beat_long_1',
                    beat_type: 'ACTION',
                    initiator: CAST[0].name,
                    action: 'Seraphina sets her bag down on the one chair that still faces the table and does not take off her coat.',
                    reaction:
                        'Hubert turns a page of the newspaper he has not read and says nothing for a full minute.'
                }
            ]
        },
        prose: buildProse(),
        editorial_harness: buildPolish(),
        lore: LORE,
        relationships: buildRelationships(),
        secret_vault: [
            {
                id: 'secret_long_1',
                title: 'Who Opened the Drawer on the Night of the Party, and What They Took Out of It',
                truth: 'It was the housekeeper, on instructions that came by post.',
                status: 'hidden',
                reveal_anchor: {
                    act_number: 4,
                    sequence_number: 8,
                    scene_number: 2,
                    scene_hint: 'When the second key is found in the coat that was sent to the cleaners'
                }
            }
        ],
        epistemic_graph: buildEpistemicGraph(),
        timestamp: Date.now()
    };
}

/** Several books with long titles, so the Bookshelf has to lay out more than one cover. */
export function buildShelfStories() {
    return [
        'A Brief and Entirely Reliable History of the Lamplighters of Vessmark, Volume the First',
        UNBREAKABLE,
        'Jo'
    ].map((title, idx) => ({
        id: `overflow_audit_shelf_${idx + 1}`,
        title,
        book_type: 'novel',
        writing_mode: 'novel',
        genre: 'Epic Historical Fantasy of Manners',
        concept: 'A shelf filler for the overflow audit.',
        cast: [],
        acts: [],
        sequences: [],
        scenes: {},
        prose: {},
        lore: [],
        timestamp: Date.now() - (idx + 1) * 1000
    }));
}

const loggedAt = (minutesAgo) => {
    const at = new Date(Date.now() - minutesAgo * 60_000);
    return { timestamp: at.toLocaleTimeString(), isoTimestamp: at.toISOString() };
};
const LONG_CALL = {
    ...loggedAt(3),
    id: 'overflow_audit_log_1',
    function: 'Writing Agent (Scene 3.2, second revision after continuity review)',
    stepId: 18,
    status: 'success',
    provider: 'openrouter',
    modelUsed: 'provider/some-extremely-long-model-identifier-with-a-date-suffix-20261129-preview',
    parameters: { maxTokens: 32768, endpoint: `https://example.invalid/${'a-very-long-path-segment/'.repeat(6)}` },
    durationMs: 1_083_120,
    promptTokens: 114_210,
    responseTokens: 14_380,
    costUsd: 1.0761,
    prompt: `https://example.invalid/${'a-very-long-path-segment/'.repeat(12)}`,
    response: PROSE_PARAGRAPH
};
/** One of each kind of row: a call, a retried one, a failed one, a failed check and a pause. */
export const LONG_LOG_ENTRIES = [
    LONG_CALL,
    { ...LONG_CALL, id: 'overflow_audit_log_2', attempts: 3, modelUsed: 'short', response: UNBREAKABLE.repeat(6) },
    {
        ...LONG_CALL,
        ...loggedAt(60 * 24 * 9),
        id: 'overflow_audit_log_3',
        function: UNBREAKABLE,
        status: 'error',
        response: '',
        error: `No answer from ${UNBREAKABLE.repeat(3)}`,
        actionTaken: 'Check the service in Settings, your credits with it, and your connection.'
    },
    {
        ...loggedAt(60 * 24 * 9),
        id: 'overflow_audit_log_4',
        function: 'Scene Agent Reviewer (Attempt 2/3)',
        stepId: 11,
        isValidation: true,
        status: 'validation_failed',
        errors: [PROSE_PARAGRAPH, UNBREAKABLE.repeat(3)]
    },
    { ...loggedAt(60 * 24 * 9), id: 'overflow_audit_log_5', isDelay: true, status: 'delay', durationSec: 12, validationSummary: PROSE_PARAGRAPH }
];
