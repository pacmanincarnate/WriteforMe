import { describe, expect, it } from 'vitest';
import {
    castVoiceOf,
    hasGenderRegisterContradiction,
    isValidVoiceDesignProfile,
    isVoiceOutdated,
    synthesizeVoiceDesignProfile,
    type VoiceCastMember
} from '@/domain/audio';
import { voiceAge, voiceGender, voiceManners } from '@/domain/audio/voicePerson';

type Person = VoiceCastMember & { name: string };

const age = (summary: string, more: VoiceCastMember = {}) => {
    const found = voiceAge({ summary, ...more }, more.name || 'Robin');
    return found && `${found.category}, ${found.detail}`;
};
const gender = (name: string, person: VoiceCastMember = {}) => voiceGender({ name, ...person }, name);
const manners = (person: VoiceCastMember | string) =>
    voiceManners(typeof person === 'string' ? { summary: person } : person)
        .map((manner) => manner.id)
        .join(' ');

describe('How old a voice is', () => {
    it.each([
        ['A lamplighter of thirty-four, steady and good at his work.', 'young adult, mid-thirties'],
        ['A widow of about thirty-four who runs the washhouse.', 'young adult, mid-thirties'],
        ["Ned's brother, about twenty-seven, a day labourer.", 'young adult, late twenties'],
        ['Clerk to the Committee, about fifty-two, neat and patient.', 'middle-aged, early fifties'],
        ['Mr. Hale, 45, keeps the lock.', 'middle-aged, mid-forties'],
        ['A sixty-eight-year-old retired pilot.', 'elderly, late sixties'],
        ['A nurse in her late forties.', 'middle-aged, late forties'],
        ['A quiet man, mid-50s, who mends nets.', 'middle-aged, mid-fifties'],
        ['Aged nine, she runs messages.', 'child, 9 years old'],
        ['Her cousin, a girl of sixteen, steals bread.', 'teenager, 16 years old'],
        ["Ned's eight-year-old nephew.", 'child, 8 years old'],
        ['Robin keeps the lock. She is forty-one, and tired of it.', 'middle-aged, early forties'],
        ['A small child.', 'child, ']
    ])('is read from "%s"', (summary, expected) => {
        expect(age(summary)).toBe(expected);
    });

    it.each([
        'A leader of thirty men.',
        'A soldier of thirty battles.',
        'She lives with her nine-year-old son.',
        'He keeps an eleven-year-old secret.',
        'He sang through the thirties and never left.',
        'An only child who hated school.',
        'An heiress with a daughter of twelve.',
        'An heiress who cares for a father in his eighties.',
        'The youngest of five, spoiled and quick to laugh.',
        'A child psychologist with a drinking problem.',
        'In his twenties he sailed. Now he mends nets.'
    ])('is not made up from "%s"', (summary) => {
        expect(age(summary)).toBeNull();
    });

    it('takes a mother of three for grown up, not for three', () => {
        expect(age('A mother of three, who rents out rooms.')).toMatch(/^middle-aged/);
    });

    it('goes by the field before the prose, and by the present before the past', () => {
        expect(age('A lamplighter of thirty-four.', { age: '61' })).toBe('elderly, early sixties');
        expect(age('A lamplighter.', { age: 'late forties' })).toBe('middle-aged, late forties');
        expect(
            age('A lamplighter.', {
                details: {
                    history: 'When Ned was sixteen his parents died. He was a child when the bridge fell.'
                }
            })
        ).toBeNull();
        expect(age('A lamplighter.', { details: { deep_profile: '"I\'m forty-one, and I feel it."' } })).toBe(
            'middle-aged, early forties'
        );
        expect(
            age('A lamplighter.', { details: { deep_profile: '"I\'m ten, fifteen minutes late."' } })
        ).toBeNull();
    });

    it('goes by standing when no number is told', () => {
        expect(age('', { name: 'Constable' })).toMatch(/^middle-aged/);
        expect(age("Violet's grandmother")).toMatch(/^elderly/);
        expect(age('', { name: 'Old Mrs. Hatch' })).toMatch(/^elderly/);
        expect(age('', { name: 'Thomas Young' })).toBeNull();
        expect(age('An orphan who runs the card table.')).toBeNull();
        expect(
            age('', { name: 'Pip', details: { history: 'Pip is a small child who sells matches.' } })
        ).toMatch(/^child/);
        expect(
            age('', { name: 'Ned', details: { history: 'Ned is thirty-four. His son is nine.' } })
        ).toMatch(/^young/);
        expect(age('A small child who sells matches.')).toMatch(/^child/);
        expect(age('His elder brother, a sailor.')).toBeNull();
    });
});

describe('Whose voice it is', () => {
    it('goes by what is said about them before the sound of the name', () => {
        expect(gender('Joshua Russell', { details: { history: 'Found with his spectacles gone.' } })).toBe(
            'male'
        );
        expect(gender('Joshua Russell')).toBe('male');
        expect(gender('Maxine', { summary: 'He keeps the lock.' })).toBe('male');
        expect(gender('Violet')).toBe('female');
    });

    it('is not misled by other people in the text', () => {
        const summary =
            'A widow who let her back room to Russell. She fed him while he measured her walls, and he, he and he wrote.';
        expect(gender('Morgan', { summary })).toBe('female');
        expect(gender('Garrity', { summary: "Violet Morgan's brother, who works for her." })).toBe('male');
        expect(
            gender('Robin', {
                details: { deep_profile: 'He turns the cup.\n\n"She said she would. She never does.' }
            })
        ).toBe('male');
    });

    it('knows who belongs to somebody from who acts on them', () => {
        const left = 'Her husband left her with two children and a bakery.';
        expect(gender('Clara', { summary: left })).toBe('female');
        expect(gender('Robin', { summary: "Tom's girlfriend, a nurse." })).toBe('female');
        expect(gender('Robin', { summary: "Violet's stepfather" })).toBe('male');
    });

    it('reads titles and people without a name', () => {
        expect(gender('Mr. Barnes')).toBe('male');
        expect(gender('Old Mrs. Hatch')).toBe('female');
        expect(gender('Man in the muffler')).toBe('male');
        expect(gender('The washerwoman')).toBe('female');
        expect(gender('Chairman')).toBe('male');
    });

    it('leaves those out who are neither', () => {
        expect(gender('Ash', { summary: 'Non-binary, a courier.' })).toBe('neutral');
        expect(gender('Unit Seven', { summary: 'An android that sorts the post.' })).toBe('neutral');
        expect(gender('Ada', { summary: 'An android. She sorts the post.' })).toBe('female');
    });
});

describe('How somebody talks', () => {
    it.each([
        ['A lamplighter, steady and spare of speech.', 'spare calm'],
        ['A day labourer with a ready tongue and a weakness for cards.', 'talker'],
        ['Her temper has got her ruled out of order.', 'fiery'],
        ['Weary and incurious; accepts an answer that fills the line.', 'weary']
    ])('is read from "%s"', (summary, expected) => {
        expect(manners(summary)).toBe(expected);
    });

    it('is not read from things, from what they are not, or from what they want', () => {
        expect(manners('She keeps a warm house, cold water and steady work.')).toBe('');
        expect(manners('He is not kind and never patient.')).toBe('');
        expect(manners({ core_desire: 'To find someone kind.', corner_role: 'THE_CHALLENGER' })).toBe('');
    });

    it('is not read from the people they deal with', () => {
        expect(manners('A lawyer who fights a ruthless developer.')).toBe('');
        expect(manners('Her cruel father sent her away. She cooks for impatient customers.')).toBe('');
        expect(manners('A lawyer with a cruel streak, an impatient man.')).toBe('fiery hard');
        expect(manners('She hides a gentle heart.')).toBe('warm');
    });

    it('joins only two that can be spoken together', () => {
        expect(manners('Reserved, with a wit that nobody expects.')).toBe('spare');
    });
});

describe('The written voice', () => {
    const ned: Person = {
        id: 'ned',
        name: 'Ned Garrity',
        corner_role: 'MAIN_CHARACTER',
        summary: 'A lamplighter of thirty-four, steady, spare of speech, who has brought up his brother.',
        vocal_cadence:
            'A young adult male voice, mid-twenties, raspy, in a deep baritone. Brisk, rapid-fire pace, cheerful and audacious delivery.'
    };

    it('says the age and the manner of the profile', () => {
        const voice = synthesizeVoiceDesignProfile(ned, ned.name, { cast: [ned] });
        expect(voice).toMatch(/^A young adult male voice, mid-thirties, /);
        expect(voice).toMatch(/reserved and steady delivery/i);
        expect(voice).not.toMatch(/cheerful|rapid|broadcast|meditation|commercial|suitable/);
        expect(isValidVoiceDesignProfile(voice)).toBe(true);
    });

    it('is always a whole description, whoever it is for', () => {
        const people: Person[] = [
            { name: 'Pip', summary: 'A boy of eight.' },
            { name: 'Ada', summary: 'An anxious girl of sixteen.' },
            { name: 'Mrs. Hatch', summary: 'Eighty-one, sharp and sarcastic.' },
            { name: 'Ash', summary: 'Non-binary, cheerful.' },
            { name: 'Someone' }
        ];
        for (const person of people) {
            const voice = synthesizeVoiceDesignProfile(person, person.name, { cast: people });
            expect(isValidVoiceDesignProfile(voice), voice).toBe(true);
            expect(hasGenderRegisterContradiction(voice), voice).toBe(false);
            expect(voice).not.toMatch(/\ba [aeiou]|undefined| {2}|,,/);
        }
    });

    it('is written again after the interview when that tells something else', () => {
        const mara: Person = { name: 'Mara', summary: 'A pilot.' };
        const early = { ...mara, vocal_cadence: synthesizeVoiceDesignProfile(mara, 'Mara') };
        expect(isVoiceOutdated(early, 'Mara')).toBe(false);
        const heard = { ...early, details: { deep_profile: '"I\'m fifty-one, and I still fly."' } };
        expect(isVoiceOutdated(heard, 'Mara')).toBe(true);
        const own = { ...heard, vocal_cadence: 'A gravelly woman, thirty, slow.' };
        expect(isVoiceOutdated(own, 'Mara')).toBe(false);
    });

    it('is offered when the one they have says something else', () => {
        const story = { cast: [ned] };
        const offered = castVoiceOf(ned, story, 0).descriptionFromProfile;
        expect(offered).toMatch(/mid-thirties/);
        const rewritten = { ...ned, vocal_cadence: offered as string };
        expect(castVoiceOf(rewritten, { cast: [rewritten] }, 0).descriptionFromProfile).toBeNull();
        // Another place in the cast gives another pitch, which is no reason to offer it again.
        const later = [{ name: 'A' }, { name: 'B' }, rewritten];
        expect(castVoiceOf(rewritten, { cast: later }, 2).descriptionFromProfile).toBeNull();
        // What the author wrote is theirs, whatever the profile says.
        const own = { ...story, user_edited: { 'cast:ned:vocal_cadence': true } };
        expect(castVoiceOf(ned, own, 0).descriptionFromProfile).toBeNull();
        expect(castVoiceOf('Narrator', story).descriptionFromProfile).toBeNull();
    });
});
