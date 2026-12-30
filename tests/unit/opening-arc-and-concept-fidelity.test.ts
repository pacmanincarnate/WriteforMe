import { describe, expect, it } from 'vitest';
import { CLASSIC_STORY_FORMS } from '@/config/storyFormBankClassic';
import { CLASSIC_FORM_SEQUENCE_GUIDES } from '@/config/storyFormGuidesClassic';
import { NARRATIVE_SEQUENCES } from '@/config/narrativeStructurePrompts';
import { DEFAULT_STORY_FORM } from '@/config/storyForms';
import { formatNameBankBlock, type NameCastOffer, type NamePlace } from '@/domain/names';
import {
    clueMatchesSceneCast,
    getActiveClueDirectivesForScene,
    parseDestination,
    parseSpineEntries,
    scenePlannerBookendsBlock,
    sequencePlannerBookendsBlock,
    type StoryBookends
} from '@/domain/story';
import { BOOKENDS_PROMPTS, PROMPTS } from '@/prompts';

describe('Concept fidelity, name-bank preservation, and cross-form Sequence 1 mini-arc', () => {
    it('instructs <name_bank> and concept prompt to preserve concept-named characters verbatim', () => {
        const offer: NameCastOffer = {
            feminine: [{ name: 'Clara Hayes', age: 29 }],
            masculine: [{ name: 'Michael Bryant', age: 40 }],
            family: ['Bryant', 'Hayes'],
            peoples: []
        };
        const place: NamePlace = {
            era: 'modern',
            bank: 'modern',
            year: 2024,
            culture: 'general',
            kin: null,
            kinds: []
        };
        const block = formatNameBankBlock(offer, place);

        expect(block).toContain('Preserve every character name already given in <concept>, <author_note>');
        expect(block).toContain('borrow a family name from below while keeping their given name intact');
        expect(PROMPTS.conceptualDevelopment).toContain('Exact Name Fidelity');
        expect(PROMPTS.conceptEnsembleTask).toContain('Exact Name Fidelity');
        expect(PROMPTS.conceptEnsembleTask).toContain('Supporting Cast (C5–C6)');
        expect(PROMPTS.conceptEnsembleTask).toContain('premise-true alliance');
    });

    it('frames Sequence 1 as an active setup mini-arc for standard forms while preserving non-conflict Kishōtenketsu', () => {
        const destination = parseDestination(
            `<response>
              <closing_scene><event>Closing event</event><stakes>High</stakes><no_return>Done</no_return></closing_scene>
              <first_turn><event>Guests arrive at the door</event><stakes>Routine broken</stakes><no_return>Inside</no_return></first_turn>
              <midpoint><event>Midpoint turn</event><stakes>Higher</stakes><no_return>Changed</no_return></midpoint>
            </response>`
        )!;
        const standardBookends: StoryBookends = {
            destination,
            spine: parseSpineEntries(
                '<response><sequence_anchor><number>2</number><opens>O2</opens><closes>C2</closes><stakes>S2</stakes></sequence_anchor></response>',
                [2]
            )
        };

        // Standard eight_sequence: active opening mini-arc, no "does not have to advance a plot"
        const seqBlockStd = sequencePlannerBookendsBlock({ form: DEFAULT_STORY_FORM, bookends: standardBookends });
        const sceneBlockStd = scenePlannerBookendsBlock({ form: DEFAULT_STORY_FORM, bookends: standardBookends }, 1);
        expect(seqBlockStd).toContain('self-contained opening mini-arc');
        expect(sceneBlockStd).toContain('self-contained opening mini-arc');
        expect(sceneBlockStd).not.toContain('It does not have to advance a plot');
        expect(DEFAULT_STORY_FORM.acts[0].sequences[0].guidance).toContain('opening mini-arc');
        expect(CLASSIC_FORM_SEQUENCE_GUIDES.eight_sequence.sequenceGuides[0].purpose).toContain('opening mini-arc');
        expect(NARRATIVE_SEQUENCES.SEQUENCE_1.context).toContain('setup mini-arc');

        // Non-conflict plain form (Kishōtenketsu): keeps contrast/observation framing without forcing antagonism
        const kisho = CLASSIC_STORY_FORMS.find((f) => f.id === 'kishotenketsu')!;
        expect(kisho).toBeDefined();
        const kishoBookends: StoryBookends = {
            destination,
            spine: parseSpineEntries(
                '<response><sequence_anchor><number>2</number><opens>O2</opens><closes>C2</closes><stakes>S2</stakes></sequence_anchor></response>',
                [2]
            )
        };
        const seqBlockKisho = sequencePlannerBookendsBlock({ form: kisho, bookends: kishoBookends });
        const sceneBlockKisho = scenePlannerBookendsBlock({ form: kisho, bookends: kishoBookends }, 1);
        expect(seqBlockKisho).toContain('without manufacturing antagonism');
        expect(sceneBlockKisho).toContain('without inventing artificial antagonists');
        expect(sceneBlockKisho).not.toContain('live interpersonal friction');
    });

    it('enforces cast-name alignment and non-duplicated secret reveals in bookends and planners', () => {
        expect(BOOKENDS_PROMPTS.bookendsDestination).toContain('exact character names from the cast list');
        expect(BOOKENDS_PROMPTS.bookendsDestination).toContain('scheduled for a sequence AFTER <midpoint>');
        expect(BOOKENDS_PROMPTS.bookendsSpine).toContain('exact character names from the cast list');
        expect(BOOKENDS_PROMPTS.bookendsSpine).toContain('land each reveal once');
        expect(PROMPTS.scenePlannerAgent).toContain('actually on-stage in <characters_present>');
        expect(PROMPTS.sceneReview).toContain('actually present in <characters_present>');
    });

    it('gates secret-vault clues on on-stage cast presence without blocking character-agnostic clues', () => {
        const cast = [
            { id: 'c1', name: 'Darren Cole' },
            { id: 'c2', name: 'Greta Lind' },
            { id: 'c3', name: 'Vanessa Park' }
        ];
        const story = {
            cast,
            secret_vault: [
                {
                    id: 'sec_1',
                    title: 'Spiked Drink',
                    truth: 'The roommates spike Darren’s drinks.',
                    status: 'dormant',
                    reveal_anchor: { act_number: 3, sequence_number: 7 },
                    clue_schedule: [
                        {
                            sequence_number: 1,
                            behavioral_directive: 'Greta offers Darren a welcome drink with a faint bitter aftertaste.',
                            benign_reason: 'Cheap mixer',
                            seeded_in_prose: false
                        }
                    ]
                },
                {
                    id: 'sec_2',
                    title: 'Hidden Ledger',
                    truth: 'The account book is forged.',
                    status: 'dormant',
                    reveal_anchor: { act_number: 3, sequence_number: 7 },
                    clue_schedule: [
                        {
                            sequence_number: 1,
                            behavioral_directive: 'A loose floorboard creaks beside the filing cabinet.',
                            benign_reason: 'Old house',
                            seeded_in_prose: false
                        }
                    ]
                }
            ]
        };

        const soloScene = {
            pov_character: 'Darren Cole',
            characters_present: ['Darren Cole']
        };
        const arrivalScene = {
            pov_character: 'Darren Cole',
            characters_present: ['Darren Cole', 'Greta Lind', 'Vanessa Park']
        };

        // Greta is absent in Scene 1.1 -> Greta's clue is gated out, while character-agnostic sec_2 still fires
        expect(clueMatchesSceneCast('Greta offers Darren a welcome drink.', cast, soloScene)).toBe(false);
        expect(clueMatchesSceneCast('Greta offers Darren a welcome drink.', cast, arrivalScene)).toBe(true);
        expect(clueMatchesSceneCast('A loose floorboard creaks.', cast, soloScene)).toBe(true);

        const soloClues = getActiveClueDirectivesForScene(story as never, 1, 1, soloScene);
        expect(soloClues.map((c) => c.secret_id)).toEqual(['sec_2']);

        const arrivalClues = getActiveClueDirectivesForScene(story as never, 1, 5, arrivalScene);
        expect(arrivalClues.map((c) => c.secret_id)).toEqual(['sec_1', 'sec_2']);

        // Backwards-compatible when sceneObj is omitted
        const omittedSceneClues = getActiveClueDirectivesForScene(story as never, 1, 1);
        expect(omittedSceneClues.map((c) => c.secret_id)).toEqual(['sec_1', 'sec_2']);
    });
});
