import { describe, expect, it } from 'vitest';
import {
    castLockKey,
    consolidateCastMember,
    isCastFieldLocked,
    lockCastField,
    sanitizeInterviewTranscript
} from '@/domain/cast';

describe('Canonical Cast: sanitizeInterviewTranscript', () => {
    it('extracts inner <first_person_interview> content even when closing tag is truncated', () => {
        const truncated = `<response>
<character_registry>Pac — 42, weary dockmaster.</character_registry>
<first_person_interview>I keep the harbor lights lit because nobody else remembers the shoals.`;
        expect(sanitizeInterviewTranscript(truncated)).toBe(
            'I keep the harbor lights lit because nobody else remembers the shoals.'
        );
    });

    it('strips <character_registry>, <vocal_cadence>, and <core_yearning> blocks if raw <response> XML leaked', () => {
        const leaked = `<response>
<character_registry>Mara — archivist.</character_registry>
<vocal_cadence>Measured alto with dry pauses.</vocal_cadence>
<core_yearning>To recover the lost manifest.</core_yearning>
Every ledger in this vault has a shadow page if you hold it to the lamp.
</response>`;
        expect(sanitizeInterviewTranscript(leaked)).toBe(
            'Every ledger in this vault has a shadow page if you hold it to the lamp.'
        );
    });

    it('leaves clean prose transcripts untouched', () => {
        const clean = 'I never trusted the harbor master, not since the winter of eighty-four.';
        expect(sanitizeInterviewTranscript(clean)).toBe(clean);
    });
});

describe('Canonical Cast: lock helpers & consolidateCastMember', () => {
    it('builds canonical lock keys and checks/sets locks cleanly', () => {
        const char = { id: 'C1', name: 'Elena Vance' };
        expect(castLockKey(char, 'vocal_cadence')).toBe('cast:C1:vocal_cadence');

        const updated = lockCastField(undefined, char, 'core_desire');
        expect(updated['cast:C1:core_desire']).toBe(true);
        expect(isCastFieldLocked({ user_edited: updated }, char, 'core_desire')).toBe(true);
        expect(isCastFieldLocked({ user_edited: updated }, char, 'core_flaw')).toBe(false);
    });

    it('folds vocal aliases into vocal_cadence and deletes all 4 aliases', () => {
        const userEdited: Record<string, boolean> = {};
        const c1 = consolidateCastMember(
            { name: 'A', vocal_profile: 'Low rasp' },
            0,
            userEdited
        );
        expect(c1.vocal_cadence).toBe('Low rasp');
        expect((c1 as Record<string, unknown>).vocal_profile).toBeUndefined();

        const c2 = consolidateCastMember(
            { name: 'B', voice_profile: 'Crisp tenor', voice_description: 'Ignored', details: { vocal_profile: 'Also ignored' } },
            1,
            userEdited
        );
        expect(c2.vocal_cadence).toBe('Crisp tenor');
        expect((c2 as Record<string, unknown>).voice_profile).toBeUndefined();
        expect((c2 as Record<string, unknown>).voice_description).toBeUndefined();
        expect((c2.details as Record<string, unknown>).vocal_profile).toBeUndefined();

        const c3 = consolidateCastMember(
            { name: 'C', details: { vocal_profile: 'Warm baritone' } },
            2,
            userEdited
        );
        expect(c3.vocal_cadence).toBe('Warm baritone');
        expect((c3.details as Record<string, unknown>).vocal_profile).toBeUndefined();
    });

    it('folds interview/personality aliases into sanitized details.deep_profile and deletes all 4 aliases', () => {
        const userEdited: Record<string, boolean> = {};
        const c = consolidateCastMember(
            {
                name: 'Pac',
                interview_psychology: '<first_person_interview>I watch the tide.',
                deep_profile: 'Top-level fallback',
                canonical_interview_voice: 'Voice fallback',
                details: { personality: 'Personality fallback' }
            },
            0,
            userEdited
        );
        expect(c.details?.deep_profile).toBe('I watch the tide.');
        expect((c as Record<string, unknown>).interview_psychology).toBeUndefined();
        expect((c as Record<string, unknown>).deep_profile).toBeUndefined();
        expect((c as Record<string, unknown>).canonical_interview_voice).toBeUndefined();
        expect((c.details as Record<string, unknown>).personality).toBeUndefined();
    });

    it('folds details.goals into core_desire (preferring non-empty updated value) and deletes details.goals', () => {
        const userEdited: Record<string, boolean> = {};
        const c = consolidateCastMember(
            {
                name: 'Elena',
                core_desire: 'Old desire',
                details: { goals: 'Archivist-updated desire' }
            },
            0,
            userEdited
        );
        expect(c.core_desire).toBe('Archivist-updated desire');
        expect((c.details as Record<string, unknown>).goals).toBeUndefined();
    });

    it('strips core_flaw from details.history when equal or prefixed, preserving genuine backstory', () => {
        const userEdited: Record<string, boolean> = {};
        const exactMatch = consolidateCastMember(
            {
                name: 'A',
                core_flaw: 'Trusts nobody',
                details: { history: 'Trusts nobody' }
            },
            0,
            userEdited
        );
        expect(exactMatch.details?.history).toBe('');

        const prefixed = consolidateCastMember(
            {
                name: 'B',
                core_flaw: 'Trusts nobody',
                details: { history: 'Trusts nobody\n\nRaised on a smuggling barge.' }
            },
            1,
            userEdited
        );
        expect(prefixed.details?.history).toBe('Raised on a smuggling barge.');
    });

    it('folds per-character lock booleans and legacy index keys into story.user_edited and deletes booleans', () => {
        const userEdited: Record<string, boolean> = {
            'cast:0:appearance': true,
            'cast.0.history': true
        };
        const c = consolidateCastMember(
            {
                id: 'C1',
                name: 'Elena',
                is_user_edited: true,
                user_edited: true,
                user_edited_cadence: true,
                user_edited_goals: true,
                user_edited_flaw: true,
                user_edited_role: true,
                user_edited_reference_text: true
            },
            0,
            userEdited
        );

        expect((c as Record<string, unknown>).is_user_edited).toBeUndefined();
        expect((c as Record<string, unknown>).user_edited).toBeUndefined();
        expect((c as Record<string, unknown>).user_edited_cadence).toBeUndefined();
        expect((c as Record<string, unknown>).user_edited_goals).toBeUndefined();
        expect((c as Record<string, unknown>).user_edited_flaw).toBeUndefined();
        expect((c as Record<string, unknown>).user_edited_role).toBeUndefined();
        expect((c as Record<string, unknown>).user_edited_reference_text).toBeUndefined();

        expect(userEdited['cast:C1:all']).toBe(true);
        expect(userEdited['cast:C1:vocal_cadence']).toBe(true);
        expect(userEdited['cast:C1:core_desire']).toBe(true);
        expect(userEdited['cast:C1:core_flaw']).toBe(true);
        expect(userEdited['cast:C1:role']).toBe(true);
        expect(userEdited['cast:C1:reference_text']).toBe(true);
        expect(userEdited['cast:C1:appearance']).toBe(true);
        expect(userEdited['cast:C1:history']).toBe(true);
        expect(userEdited['cast:0:appearance']).toBeUndefined();
        expect(userEdited['cast.0.history']).toBeUndefined();
    });
});
