import { describe, expect, it } from 'vitest';
import { cleanCharacterNames, splitCharacterList } from '@/domain/continuity/characterNames';

describe('who is present in a scene', () => {
    it('does not split a note in brackets into a second character', () => {
        expect(splitCharacterList("Mara Voss, Dana Reyes (glimpsed, at her window), Tomas and Ilse")).toEqual([
            'Mara Voss',
            'Dana Reyes (glimpsed, at her window)',
            'Tomas',
            'Ilse'
        ]);
    });

    it('keeps a name that only contains "and"', () => {
        expect(splitCharacterList('Alexander, Miranda; Sandy\n- Rolanda')).toEqual([
            'Alexander',
            'Miranda',
            'Sandy',
            'Rolanda'
        ]);
    });

    it('repairs a stored list that was already split through a note', () => {
        expect(cleanCharacterNames(['Mara Voss', 'Dana Reyes (glimpsed', "'at her window)", 'Tomas'])).toEqual([
            'Mara Voss',
            'Dana Reyes',
            'Tomas'
        ]);
    });

    it('drops what is not a name', () => {
        expect(cleanCharacterNames(['[Circular]', '(offstage)', '...', 'at the door', 'Ilse', 'ilse', { name: 'Bo' }])).toEqual([
            'Ilse',
            'Bo'
        ]);
    });

    it('keeps a whole note and odd but real names', () => {
        expect(cleanCharacterNames('Lo (by text), the Warden, "Old Tom", Inés de la Cruz')).toEqual([
            'Lo (by text)',
            'the Warden',
            'Old Tom',
            'Inés de la Cruz'
        ]);
    });
});
