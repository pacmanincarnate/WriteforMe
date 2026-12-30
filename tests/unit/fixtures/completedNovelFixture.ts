import type { Story, UnifiedStoryMemory } from '@/types';

export function makeCompletedNovelFixture(): Partial<Story> & Record<string, unknown> {
    const memory: UnifiedStoryMemory = {
        version: 1,
        selected_slot_keys: ['season', 'weather', 'injury_status'],
        entities: {
            world_main: { id: 'world_main', primitive: 'world', subtype: 'global', canonical_name: 'World', aliases: [], created_coord: '0.0', merged_into_id: null },
            char_elena: { id: 'char_elena', primitive: 'character_ref', subtype: 'person', canonical_name: 'Elena Vance', aliases: ['Elena', 'The Widow of Harbor Nine'], created_coord: '0.0', last_touched_coord: '8.2', merged_into_id: null },
            char_marcus: { id: 'char_marcus', primitive: 'character_ref', subtype: 'person', canonical_name: 'Marcus Cole', aliases: ['Marcus'], created_coord: '0.0', last_touched_coord: '8.2', merged_into_id: null },
            place_lighthouse: { id: 'place_lighthouse', primitive: 'place', subtype: 'building', canonical_name: 'Old Lighthouse', aliases: ['Lighthouse', 'Charred Ruin'], created_coord: '0.0', last_touched_coord: '8.1', merged_into_id: null },
            place_seq3_bunker: { id: 'place_seq3_bunker', primitive: 'place', subtype: 'building', canonical_name: 'Submerged Radio Bunker', aliases: ['Bunker'], created_coord: '3.1', merged_into_id: null },
            place_seq7_vault: { id: 'place_seq7_vault', primitive: 'place', subtype: 'building', canonical_name: 'Sunken Cathedral Vault', aliases: ['Cathedral Vault'], created_coord: '7.1', merged_into_id: null },
            obj_brass_key: { id: 'obj_brass_key', primitive: 'object', subtype: 'key_item', canonical_name: 'Brass Harbor Key', aliases: ['Brass Key'], created_coord: '0.0', attached_to: 'char_marcus', last_touched_coord: '5.1', merged_into_id: null },
            obj_seq23_letter: { id: 'obj_seq23_letter', primitive: 'object', subtype: 'key_item', canonical_name: 'Waterlogged Ledger', aliases: ['Ledger'], created_coord: '2.3', attached_to: 'char_elena', merged_into_id: null },
            obj_seq6_flare: { id: 'obj_seq6_flare', primitive: 'object', subtype: 'key_item', canonical_name: 'Red Signal Flare', aliases: ['Signal Flare'], created_coord: '6.1', attached_to: 'char_elena', merged_into_id: null }
        },
        active_heads: {},
        state_slots: [
            { id: 'slot_season_0', entity_id: 'world_main', slot_key: 'season', value: 'Late autumn', created_coord: '0.0', valid_from_coord: '0.0', valid_until_coord: null, valid_from_day: 0, expires_at_day: null, expires_on_break: false, hidden_from_context: false, superseded_by_id: null },
            { id: 'slot_injury_22', entity_id: 'char_elena', slot_key: 'injury_status', value: 'Sprained left wrist from pier ladder', created_coord: '2.2', valid_from_coord: '2.2', valid_until_coord: '2.3', valid_from_day: 2, expires_at_day: 8, expires_on_break: false, hidden_from_context: false, superseded_by_id: 'slot_injury_23' },
            { id: 'slot_injury_23', entity_id: 'char_elena', slot_key: 'injury_status', value: 'STALE_SCENE_23_BURN_SCAR', created_coord: '2.3', valid_from_coord: '2.3', valid_until_coord: '8.1', valid_from_day: 2, expires_at_day: 20, expires_on_break: false, hidden_from_context: false, superseded_by_id: 'slot_injury_81' },
            { id: 'slot_injury_81', entity_id: 'char_elena', slot_key: 'injury_status', value: 'FUTURE_SEQ8_GUNSHOT_SHOULDER', created_coord: '8.1', valid_from_coord: '8.1', valid_until_coord: null, valid_from_day: 14, expires_at_day: null, expires_on_break: false, hidden_from_context: false, superseded_by_id: null }
        ],
        pinned_flags: [
            { id: 'flag_21', entity_id: 'char_elena', statement: 'Elena promised the harbormaster to return the manifest by Day 4', created_coord: '2.1', resolved_at_coord: '2.3' },
            { id: 'flag_23_own', entity_id: 'char_elena', statement: 'STALE_SCENE_23_OWN_FLAG', created_coord: '2.3', resolved_at_coord: null },
            { id: 'flag_72_future', entity_id: 'world_main', statement: 'FUTURE_SEQ7_LIGHTHOUSE_COLLAPSED', created_coord: '7.2', resolved_at_coord: null }
        ],
        canon_entries: [
            { id: 'canon_user_1', topic: 'Tide Bell Law', statement: 'Ships may not cross the reef after the third tide bell.', entity_ids: ['world_main', 'place_seq7_vault'], primary_entity_id: 'place_seq7_vault', category: 'world_rule', scope: 'global', authority: 'user_canon', salience: 0.9, created_coord: '0.0', valid_from_coord: '0.0', parent_canon_id: null, status: 'superseded', times_injected: 11, times_referenced: 4, last_used_coord: '8.2' },
            { id: 'canon_22', topic: 'Dock Nine Code', statement: 'The rusted gate at Dock Nine opens with a double knock.', entity_ids: ['place_lighthouse'], category: 'general', scope: 'local', authority: 'prose_derived', salience: 0.7, created_coord: '2.2', valid_from_coord: '2.2', parent_canon_id: null, status: 'active' },
            { id: 'canon_23_own', topic: 'Scene 2.3 Stale Cipher', statement: 'STALE_SCENE_23_CIPHER_NOTE', entity_ids: ['place_lighthouse'], category: 'general', scope: 'local', authority: 'prose_derived', salience: 0.8, created_coord: '2.3', valid_from_coord: '2.3', parent_canon_id: null, status: 'active' },
            { id: 'canon_72_future', topic: 'Sunken Vault Discovery', statement: 'FUTURE_SEQ7_VAULT_EXPLOSION_CANON', entity_ids: ['place_lighthouse'], category: 'general', scope: 'global', authority: 'prose_derived', salience: 0.9, created_coord: '7.2', valid_from_coord: '7.2', parent_canon_id: null, status: 'active' }
        ],
        scene_handoffs: [
            { coord: '2.2', story_day: 2, bullets: ['Elena limped off the pier ladder at dusk'] },
            { coord: '2.3', story_day: 2, bullets: ['STALE_SCENE_23_HANDOFF'] },
            { coord: '8.1', story_day: 14, bullets: ['FUTURE_SEQ8_HANDOFF'] }
        ],
        custody_transfers: [
            { id: 'cust_23', object_id: 'obj_brass_key', from_holder_id: 'char_elena', to_holder_id: 'place_lighthouse', created_coord: '2.3', valid_from_coord: '2.3', valid_until_coord: '5.1' },
            { id: 'cust_51', object_id: 'obj_brass_key', from_holder_id: 'place_lighthouse', to_holder_id: 'char_marcus', created_coord: '5.1', valid_from_coord: '5.1', valid_until_coord: null }
        ],
        alias_records: [
            { id: 'al_1', entity_id: 'char_elena', alias: 'The Widow of Harbor Nine', created_coord: '7.1' },
            { id: 'al_2', entity_id: 'place_lighthouse', alias: 'Charred Ruin', created_coord: '8.1' }
        ],
        world_clock: { story_day: 14, last_coord: '8.2' }
    };

    return {
        id: 'story_completed_novel',
        title: 'Tide Bell',
        concept: 'A coastal archivist uncovers a smuggling ring.',
        status_quo: 'Rain lashes the quiet harbor of Saltmarch.',
        acts: [
            { number: 1, title: 'The Quiet Harbor' },
            { number: 2, title: 'Rising Water' },
            { number: 3, title: 'The Reckoning' }
        ],
        sequences: [
            { number: 1, parent_act: 1, title: 'Arrival', description: 'Elena inspects the lighthouse.', scenes: [{ title: 'Legacy Embedded Scene 1.1' }] },
            { number: 2, parent_act: 1, title: 'Pier Clues', description: 'Elena investigates Dock Nine.' },
            { number: 3, parent_act: 2, title: 'The Radio Bunker', description: 'Elena searches for the hidden transmitter.', scenes: [{ title: 'OLD_SEQ3_STALE_SCENE_TITLE' }] },
            { number: 4, parent_act: 2, title: 'Stormfront', description: 'Marcus vanishes.' },
            { number: 5, parent_act: 2, title: 'The Key Changes Hands', description: 'A midnight exchange.' },
            { number: 6, parent_act: 2, title: 'Signal Fire', description: 'Flares over the cove.' },
            { number: 7, parent_act: 3, title: 'The Confession', description: 'The conspiracy is exposed.' },
            { number: 8, parent_act: 3, title: 'Aftermath', description: 'Dawn over Saltmarch.' }
        ],
        scenes: {
            '0': [{ id: '1.1', number: '1.1', title: 'Salt Fog', setting: 'Old Lighthouse', pov_character: 'Elena Vance', characters_present: ['Elena Vance', 'Marcus Cole'] }],
            '1': [
                { id: '2.1', number: '2.1', title: 'Harbor Ledger', setting: 'Old Lighthouse', pov_character: 'Elena Vance', characters_present: ['Elena Vance'] },
                { id: '2.2', number: '2.2', title: 'Pier Ladder', setting: 'Old Lighthouse', pov_character: 'Elena Vance', characters_present: ['Elena Vance', 'Marcus Cole'] },
                { id: '2.3', number: '2.3', title: 'Midnight Lock', setting: 'Old Lighthouse', pov_character: 'Elena Vance', characters_present: ['Elena Vance', 'Marcus Cole'], transition_from_prev: 'immediately after' },
                { id: '2.4', number: '2.4', title: 'After The Lock', setting: 'Old Lighthouse', pov_character: 'Elena Vance', characters_present: ['Elena Vance'] }
            ],
            '2': [{ id: '3.1', number: '3.1', title: 'OLD_SEQ3_SCENE_31', setting: 'Submerged Radio Bunker', pov_character: 'Elena Vance', characters_present: ['Elena Vance'] }],
            '6': [{ id: '7.2', number: '7.2', title: 'Vault Confrontation', setting: 'Sunken Cathedral Vault', pov_character: 'Elena Vance', characters_present: ['Elena Vance', 'Marcus Cole'] }],
            '7': [{ id: '8.1', number: '8.1', title: 'Final Harbor', setting: 'Old Lighthouse', pov_character: 'Elena Vance', characters_present: ['Elena Vance', 'Marcus Cole'] }]
        },
        beats: {
            '0-0': [{ action: 'Arrive at lighthouse' }],
            '1-2': [{ action: 'Pick midnight lock' }],
            '2-0': [{ action: 'OLD_SEQ3_BEAT' }],
            '7-0': [{ action: 'Final confrontation' }]
        },
        prose: {
            '0-0': { final: 'Elena climbed the lighthouse steps in salt fog.' },
            '1-0': { final: 'Elena promised the harbormaster to return the manifest.' },
            '1-1': { final: 'Elena sprained her left wrist on the wet pier ladder.' },
            '1-2': { final: 'STALE_SCENE_23_PROSE_CONTENT' },
            '1-3': { final: 'FUTURE_SCENE_24_PROSE_CONTENT' },
            '2-0': { final: 'OLD_SEQ3_PROSE_CONTENT' },
            '6-0': { final: 'FUTURE_SEQ7_SECRET_REVEAL_PROSE' },
            '7-0': { final: 'FUTURE_SEQ8_CLIMAX_PROSE' }
        },
        performance_sheets: {
            '1-1': { version: 1, lines: { l1: 'keep' } },
            '2-0': { version: 1, lines: { l1: 'OLD_SEQ3_PERF' } },
            '7-0': { version: 1, lines: { l1: 'FUTURE_SEQ8_PERF' } }
        },
        story_memory: {
            acts: {
                '1': { actNumber: 1, title: 'The Quiet Harbor', summary: 'ACT1_FULL_SUMMARY_INCLUDING_SCENE_24_SPOILER', updatedAt: 10 },
                '2': { actNumber: 2, title: 'Rising Water', summary: 'FUTURE_ACT2_SUMMARY', updatedAt: 20 },
                '3': { actNumber: 3, title: 'The Reckoning', summary: 'FUTURE_ACT3_SUMMARY', updatedAt: 30 }
            },
            sequences: {
                '0': { seqIdx: 0, seqNumber: 1, parentAct: 1, title: 'Arrival', summary: 'Elena arrived at Saltmarch Lighthouse.', sceneCount: 1, updatedAt: 1 },
                '1': { seqIdx: 1, seqNumber: 2, parentAct: 1, title: 'Pier Clues', summary: 'SEQ2_FULL_SUMMARY_INCLUDING_SCENE_24', sceneCount: 4, updatedAt: 2 },
                '2': { seqIdx: 2, seqNumber: 3, parentAct: 2, title: 'The Radio Bunker', summary: 'OLD_SEQ3_SUMMARY', sceneCount: 1, updatedAt: 3 },
                '6': { seqIdx: 6, seqNumber: 7, parentAct: 3, title: 'The Confession', summary: 'FUTURE_SEQ7_SUMMARY', sceneCount: 1, updatedAt: 7 }
            },
            scenes: {
                '0-0': { key: '0-0', seqIdx: 0, sceneIdx: 0, sceneNumber: '1.1', title: 'Salt Fog', synopsis: 'Elena reached Saltmarch Lighthouse.', updatedAt: 1 },
                '1-0': { key: '1-0', seqIdx: 1, sceneIdx: 0, sceneNumber: '2.1', title: 'Harbor Ledger', synopsis: 'Elena inspected the harbor ledger.', updatedAt: 2 },
                '1-1': { key: '1-1', seqIdx: 1, sceneIdx: 1, sceneNumber: '2.2', title: 'Pier Ladder', synopsis: 'Elena Vance hurt her wrist on the pier ladder.', updatedAt: 3 },
                '1-2': { key: '1-2', seqIdx: 1, sceneIdx: 2, sceneNumber: '2.3', title: 'Midnight Lock', synopsis: 'STALE_SCENE_23_SYNOPSIS', updatedAt: 4 },
                '1-3': { key: '1-3', seqIdx: 1, sceneIdx: 3, sceneNumber: '2.4', title: 'After The Lock', synopsis: 'FUTURE_SCENE_24_SYNOPSIS', updatedAt: 5 },
                '2-0': { key: '2-0', seqIdx: 2, sceneIdx: 0, sceneNumber: '3.1', title: 'OLD_SEQ3_SCENE_31', synopsis: 'OLD_SEQ3_SCENE_SYNOPSIS', updatedAt: 6 },
                '6-0': { key: '6-0', seqIdx: 6, sceneIdx: 0, sceneNumber: '7.2', title: 'Vault Confrontation', synopsis: 'FUTURE_SEQ7_SCENE_SYNOPSIS', updatedAt: 7 },
                '7-0': { key: '7-0', seqIdx: 7, sceneIdx: 0, sceneNumber: '8.1', title: 'Final Harbor', synopsis: 'FUTURE_SEQ8_SCENE_SYNOPSIS', updatedAt: 8 }
            }
        },
        story_so_far: 'FUTURE_SEQ8_FULL_BOOK_STORY_SO_FAR',
        cast: [
            {
                id: 'C1',
                name: 'Elena Vance',
                role: 'Harbor Archivist',
                is_initial_cast: true,
                core_flaw: 'Trusts records over people',
                core_desire: 'FUTURE_SEQ8_CLIMAX_DESIRE_FORGIVE_MARCUS',
                initial_core_desire: 'Keep the Saltmarch archives orderly and quiet',
                aliases: ['Elena', 'The Widow of Harbor Nine'],
                initial_aliases: ['Elena'],
                details: {
                    deep_profile: 'Elena speaks in clipped archival precision.',
                    history: 'Born in Saltmarch.\n[New]: LEGACY_BACKFILLED_PROSE_HISTORY\n[New]: User pinned family crest\n[New]: Found the pier key\n[New]: STALE_SCENE_23_HISTORY\n[New]: FUTURE_SEQ8_HISTORY',
                    story_events: 'Identified in conceptual worldbuilding\n[So far]: FUTURE_DIGEST_THROUGH_SEQ7\n- FUTURE_SEQ8_EVENT',
                    history_entries: [
                        { coord: '0.0', text: 'LEGACY_BACKFILLED_PROSE_HISTORY', source: 'init' },
                        { coord: 'user', text: 'User pinned family crest', source: 'user' },
                        { coord: '2.2', text: 'Found the pier key', source: 'archivist' },
                        { coord: '2.3', text: 'STALE_SCENE_23_HISTORY', source: 'archivist' },
                        { coord: '8.1', text: 'FUTURE_SEQ8_HISTORY', source: 'archivist' }
                    ],
                    story_event_entries: [
                        { coord: '0.0', text: 'LEGACY_BACKFILLED_EVENT', source: 'init' },
                        { coord: 'user', text: 'User added harbor oath', source: 'user' },
                        { coord: '2.2', text: 'Climbed the wet pier ladder', source: 'archivist' },
                        { coord: '2.3', text: 'STALE_SCENE_23_EVENT', source: 'archivist' },
                        { coord: '3.1', text: 'OLD_SEQ3_EVENT', source: 'archivist' },
                        { coord: '8.1', text: 'FUTURE_SEQ8_EVENT', source: 'archivist' }
                    ],
                    story_events_digest: { text: 'FUTURE_DIGEST_THROUGH_SEQ7', through: '7.2', count: 14 },
                    desire_entries: [
                        { coord: '2.1', text: 'Track down the missing tide manifest', source: 'archivist' },
                        { coord: '2.3', text: 'STALE_SCENE_23_DESIRE', source: 'archivist' },
                        { coord: '3.1', text: 'OLD_SEQ3_DESIRE', source: 'archivist' },
                        { coord: '8.1', text: 'FUTURE_SEQ8_CLIMAX_DESIRE_FORGIVE_MARCUS', source: 'archivist' }
                    ]
                }
            },
            {
                id: 'C2',
                name: 'Marcus Cole',
                role: 'Harbor Pilot',
                is_initial_cast: true,
                core_flaw: 'Hides guilt behind charm',
                core_desire: 'LEGACY_END_OF_BOOK_UNSNAPSHOT_DESIRE',
                details: {
                    deep_profile: 'Marcus smells of diesel and rain.',
                    history: 'Pilot for twelve winters.',
                    story_events: 'Identified in conceptual worldbuilding',
                    story_events_digest: { text: 'LEGACY_ORPHAN_DIGEST_WITHOUT_ENTRIES', through: '8.1', count: 8 }
                }
            },
            {
                id: 'C7',
                name: 'Inspector Mercer',
                role: 'Port Inspector',
                spawned_dynamically: true,
                created_coord: '3.1',
                core_desire: 'OLD_SEQ3_SPAWNED_INSPECTOR_DESIRE',
                details: { deep_profile: 'Interviewed dynamically in sequence 3.', history: 'Arrived in Sequence 3.', story_events: 'Entered in Sequence 3' }
            },
            {
                id: 'char_9',
                name: 'Captain Harrow',
                role: 'Smuggler Captain',
                spawned_dynamically: true,
                created_coord: '7.1',
                core_desire: 'FUTURE_SEQ7_CAPTAIN_DESIRE',
                details: { deep_profile: 'Arrived in Sequence 7.', history: 'Smuggler captain.', story_events: 'Entered in Sequence 7' }
            }
        ],
        cast_board: { sides: [{ name: 'Harbor', members: ['C1', 'C7', 'Inspector Mercer', 'Captain Harrow'] }] },
        user_edited: { 'cast:C7:core_desire': true, 'cast:Inspector Mercer:role': true, 'cast.Inspector Mercer.goals': true, 'cast:C1:core_flaw': true },
        character_states: {
            'Elena Vance': {
                name: 'Elena Vance',
                physical_state: 'FUTURE_SEQ8_WOUNDED_SHOULDER',
                emotional_state: 'FUTURE_SEQ8_EXHAUSTED_TRIUMPH',
                unresolved_tension: 'FUTURE_SEQ8_TENSION',
                location: 'FUTURE_SEQ8_BURNED_DOCK',
                last_updated_scene: '8.1',
                snapshots: {
                    '2.2': { physical_state: 'Sprained wrist on pier', emotional_state: 'Alert and suspicious', unresolved_tension: 'Needs the missing ledger', location: 'Saltmarch Pier' },
                    '2.3': { physical_state: 'STALE_SCENE_23_STATE', emotional_state: 'STALE_SCENE_23_EMOTION', unresolved_tension: 'STALE_SCENE_23_TENSION', location: 'STALE_SCENE_23_LOCATION' },
                    '3.1': { physical_state: 'OLD_SEQ3_STATE', emotional_state: 'OLD_SEQ3_EMOTION', unresolved_tension: 'OLD_SEQ3_TENSION', location: 'Submerged Radio Bunker' },
                    '8.1': { physical_state: 'FUTURE_SEQ8_WOUNDED_SHOULDER', emotional_state: 'FUTURE_SEQ8_EXHAUSTED_TRIUMPH', unresolved_tension: 'FUTURE_SEQ8_TENSION', location: 'FUTURE_SEQ8_BURNED_DOCK' }
                }
            },
            'Marcus Cole': {
                name: 'Marcus Cole',
                physical_state: 'FUTURE_SEQ8_LEGACY_INJURY',
                emotional_state: 'FUTURE_SEQ8_LEGACY_REMORSE',
                unresolved_tension: 'FUTURE_SEQ8_LEGACY_TENSION',
                location: 'Sunken Cathedral Vault',
                last_updated_scene: '8.1'
            }
        },
        relationships: {
            'Elena Vance->Marcus Cole': {
                current: 'FUTURE_SEQ8_BROKEN_ALLIANCE',
                initial_feeling: 'Polite professional distance',
                hidden_tension: 'FUTURE_SEQ8_SECRET_BETRAYAL_TENSION',
                initial_hidden_tension: 'He avoids her questions about the night shift',
                trust_level: 1,
                initial_trust_level: 6,
                created_coord: '0.0',
                history: [
                    { chapter: 'Act 1, Starting', coord: '0.0', change: 'Polite professional distance (Initial Dynamic)', feeling: 'Polite professional distance', trust_level: 6, hidden_tension: 'He avoids her questions about the night shift' },
                    { chapter: 'Act 1, Scene 2.2', coord: '2.2', change: 'Wary partnership (Shared ladder rescue)', feeling: 'Wary partnership', trust_level: 7, hidden_tension: 'She noticed his wet boots' },
                    { chapter: 'Act 1, Scene 2.3', coord: '2.3', change: 'STALE_SCENE_23_REL_FEELING (Lock)', feeling: 'STALE_SCENE_23_REL_FEELING', trust_level: 4, hidden_tension: 'STALE_SCENE_23_REL_TENSION' },
                    { chapter: 'Act 2, Scene 3.1', coord: '3.1', change: 'OLD_SEQ3_REL_FEELING (Bunker)', feeling: 'OLD_SEQ3_REL_FEELING', trust_level: 3, hidden_tension: 'OLD_SEQ3_REL_TENSION' },
                    { chapter: 'Act 3, Scene 8.1', coord: '8.1', change: 'FUTURE_SEQ8_BROKEN_ALLIANCE (Confession)', feeling: 'FUTURE_SEQ8_BROKEN_ALLIANCE', trust_level: 1, hidden_tension: 'FUTURE_SEQ8_SECRET_BETRAYAL_TENSION' }
                ]
            },
            'Marcus Cole->Elena Vance': {
                current: 'FUTURE_SEQ8_LEGACY_REL',
                initial_feeling: 'Charming deflection',
                hidden_tension: 'FUTURE_SEQ8_LEGACY_HIDDEN_TENSION',
                trust_level: 2,
                history: [
                    { chapter: 'Act 1, Starting', change: 'Charming deflection (Initial Dynamic)' },
                    { chapter: 'Act 3, Scene 8.1', change: 'FUTURE_SEQ8_LEGACY_REL (Climax)' }
                ]
            },
            'Elena Vance->Captain Harrow': {
                current: 'FUTURE_SEQ7_ENEMIES',
                created_coord: '7.1',
                trust_level: 1,
                history: [{ chapter: 'Act 3, Scene 7.1', coord: '7.1', change: 'Met in vault' }]
            }
        },
        secret_vault: [
            {
                id: 'sec_marcus_smuggler',
                title: 'The Harbor Conspiracy',
                truth: 'Marcus sank the inspection cutter in 2019 to hide the opium crates',
                status: 'revealed',
                revealed_in_scene: '7.2',
                reveal_anchor: { act_number: 3, sequence_number: 7, scene_number: 2 },
                cover_story: {
                    character_masks: {
                        'Marcus Cole': {
                            history_mask: 'Steady harbor pilot with a clean safety record.',
                            apparent_flaw: 'Overly cautious during winter squalls.'
                        }
                    }
                },
                public_cover_story: 'The inspection cutter struck an uncharted reef in fog.',
                clue_schedule: [
                    { sequence_number: 2, scene_number: 3, behavioral_directive: 'Marcus flinches when the 2019 reef chart is unrolled.', benign_reason: 'Draft from the broken window.', seeded_in_prose: true, seeded_in_scene: '2.3' },
                    { sequence_number: 3, scene_number: 1, behavioral_directive: 'A rusted cutter badge sits in the bunker.', benign_reason: 'Old salvage debris.', seeded_in_prose: true, seeded_in_scene: '3.1' }
                ]
            }
        ],
        epistemic_graph: {
            propositions: {
                prop_emergent_21: { id: 'prop_emergent_21', subject_id: 'char_elena', predicate: 'DISCOVERED', object_id: 'obj_brass_key', claim_text: 'The harbor ledger is missing page twelve', objective_truth: 'TRUE', world_valid_from_scene: '2.1', world_valid_to_scene: null, tell_seeded_scenes: [] },
                prop_emergent_23: { id: 'prop_emergent_23', subject_id: 'char_elena', predicate: 'DISCOVERED', object_id: 'obj_seq23_letter', claim_text: 'STALE_SCENE_23_EPISTEMIC_CLAIM', objective_truth: 'TRUE', world_valid_from_scene: '2.3', world_valid_to_scene: null, tell_seeded_scenes: [] },
                prop_emergent_31: { id: 'prop_emergent_31', subject_id: 'char_elena', predicate: 'DISCOVERED', object_id: 'place_seq3_bunker', claim_text: 'OLD_SEQ3_EPISTEMIC_CLAIM', objective_truth: 'TRUE', world_valid_from_scene: '3.1', world_valid_to_scene: null, tell_seeded_scenes: [] },
                prop_emergent_72: { id: 'prop_emergent_72', subject_id: 'char_elena', predicate: 'DISCOVERED', object_id: 'char_marcus', claim_text: 'FUTURE_SEQ7_EPISTEMIC_CLAIM', objective_truth: 'TRUE', world_valid_from_scene: '7.2', world_valid_to_scene: null, tell_seeded_scenes: [] }
            },
            holds_belief_edges: [
                { id: 'hb_21', holder_id: 'char_elena', proposition_id: 'prop_emergent_21', stance: 'BELIEVES_TRUE', confidence: 0.9, source_type: 'DIRECT_OBSERVATION', acquired_at_scene: '2.1', invalidated_at_scene: '2.3' },
                { id: 'hb_23', holder_id: 'char_elena', proposition_id: 'prop_emergent_23', stance: 'BELIEVES_TRUE', confidence: 0.9, source_type: 'DIRECT_OBSERVATION', acquired_at_scene: '2.3', invalidated_at_scene: null },
                { id: 'hb_31', holder_id: 'char_elena', proposition_id: 'prop_emergent_31', stance: 'BELIEVES_TRUE', confidence: 0.9, source_type: 'DIRECT_OBSERVATION', acquired_at_scene: '3.1', invalidated_at_scene: null },
                { id: 'hb_72', holder_id: 'char_elena', proposition_id: 'prop_emergent_72', stance: 'BELIEVES_TRUE', confidence: 0.9, source_type: 'DIRECT_OBSERVATION', acquired_at_scene: '7.2', invalidated_at_scene: null }
            ],
            second_order_edges: [],
            cascade_log: []
        },
        bookends: { opening: 'Fog over Saltmarch', spine: ['Seq 1 beat'] },
        series: {
            id: 'ser_1',
            title: 'Saltmarch Chronicles',
            book_number: 2,
            previous_books: [],
            contract_violations: [{ rule: 'must_stay_hidden', subject: 'sec_marcus_smuggler', evidence: 'late violation' }],
            plan: {
                series_question: 'Who controls Saltmarch Harbor?',
                series_thematic_argument: 'Truth outlasts silence.',
                long_arcs: [],
                endgame_note: 'Harbor ledger exposed.',
                books: [],
                revisions: [],
                secrets: [
                    {
                        id: 'series_sec_1',
                        title: 'The Harbor Vault',
                        layers: [{ layer: 1, truth: 'Book 2 layer', reveal_book: 2, status: 'revealed' }],
                        seeded_clues: [
                            { book: 1, scene: '4.1', directive: 'Book 1 clue kept' },
                            { book: 2, scene: '2.2', directive: 'Book 2 clue dropped' }
                        ]
                    }
                ]
            }
        },
        open_threads: [
            {
                id: 'S1',
                title: 'Missing Cutter',
                description: 'Find who sank the cutter.',
                source: 'plan',
                origin_book: 1,
                status: 'resolved',
                touches: [
                    { book: 1, scene: '6.1', note: 'Book 1 touch kept' },
                    { book: 2, scene: '7.1', note: 'Book 2 touch dropped' }
                ],
                last_note: 'Book 2 touch dropped'
            },
            { id: 'S2', title: 'Model Thread', description: 'Spawned during Book 2.', source: 'model', origin_book: 2, status: 'open' }
        ],
        memory
    };
}
