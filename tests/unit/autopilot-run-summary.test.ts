import { describe, expect, it } from 'vitest';
import {
    describeAutopilotRun,
    type AutopilotRunFacts,
    type AutopilotSpending
} from '@/domain/autopilot/runSummary';

const facts = (extra: Partial<AutopilotRunFacts> = {}): AutopilotRunFacts => ({
    title: 'The Last Lamp',
    isStarted: true,
    scenesLeft: 22,
    plannedScenesLeft: 3,
    wordsLeft: 28_412,
    planningModel: 'claude-sonnet-5-6',
    writingModel: 'claude-sonnet-5-6',
    pauseAt: 'never',
    ...extra
});

describe('describeAutopilotRun', () => {
    it('says what a new story will be', () => {
        expect(describeAutopilotRun(facts({ isStarted: false, wordsLeft: 6000 }))).toBe(
            'Plans and writes “The Last Lamp”, about 6,000 words, with claude-sonnet-5-6.'
        );
    });

    it('says what is left of a started one', () => {
        expect(describeAutopilotRun(facts())).toBe(
            'Writes the rest of “The Last Lamp”: 22 more scenes, about 28,000 words, with claude-sonnet-5-6. The scenes you planned are kept.'
        );
        expect(describeAutopilotRun(facts({ scenesLeft: 1, wordsLeft: -300 }))).toContain(
            '1 more scene, with'
        );
        expect(describeAutopilotRun(facts({ plannedScenesLeft: 0 }))).not.toContain('are kept');
    });

    it('names both models when they differ, without the service in front', () => {
        expect(
            describeAutopilotRun(facts({ planningModel: 'google/gemini-3-pro', pauseAt: 'sequence' }))
        ).toBe(
            'Writes the rest of “The Last Lamp”: 22 more scenes, about 28,000 words, with gemini-3-pro for the plan and claude-sonnet-5-6 for the text. The scenes you planned are kept. Pauses after every sequence.'
        );
    });

    describe('what it takes, and what stops it', () => {
        const told = (extra: Partial<AutopilotSpending>, other: Partial<AutopilotRunFacts> = {}) => {
            const spending: AutopilotSpending = {
                forecast: { usd: [8, 25], minutes: [120, 300] },
                cap: 0,
                capCounts: 'all',
                unpricedModel: '',
                hasPaidCheck: false,
                ...extra
            };
            return describeAutopilotRun(facts({ spending, ...other })).split('\n\n')[1];
        };
        const nothing = { usd: null, minutes: null };

        it('gives the forecast, and what is not in it', () => {
            expect(told({})).toBe('Expect $8 to $25 and 2 to 5 hours.');
            expect(told({}, { pauseAt: 'scene' })).toBe('Expect $8 to $25 and 2 to 5 hours in all.');
            expect(told({ hasPaidCheck: true })).toBe('Expect $8 to $25 and 2 to 5 hours, plus polishing.');
            expect(told({ forecast: nothing, hasPaidCheck: true })).toBe(
                'What polishing takes is not known in advance.'
            );
            expect(told({ forecast: nothing })).toBeUndefined();
        });

        it('compares the cap with the forecast of a run that goes to the end', () => {
            expect(told({ cap: 5 })).toContain(' Your $5 cap will likely pause it before the end.');
            expect(told({ cap: 12.5 })).toContain(' Your $12.50 cap may pause it before the end.');
            expect(told({ cap: 30 })).toContain(' Pauses when it has spent $30.');
            expect(told({ cap: 5 }, { pauseAt: 'scene' })).toContain(' Pauses when it has spent $5.');
        });

        it('says what the cap cannot count', () => {
            const unpricedModel = 'vendor/new-model';
            const forecast = { usd: null, minutes: null };
            expect(told({ forecast, unpricedModel })).toBe('The price of new-model is not known.');
            expect(told({ forecast, unpricedModel, cap: 15, capCounts: 'none' })).toBe(
                'Your $15 cap cannot stop it: the price of new-model is not known.'
            );
            expect(told({ forecast, unpricedModel, cap: 15, capCounts: 'some' })).toBe(
                'Your $15 cap does not count new-model: its price is not known.'
            );
            expect(told({ forecast, unpricedModel, cap: 15 })).toBe(
                'The price of new-model is not known. Pauses when it has spent $15.'
            );
        });
    });

    it('says when only the check is left', () => {
        expect(describeAutopilotRun(facts({ scenesLeft: 0, wordsLeft: 0 }))).toBe(
            'Every scene of “The Last Lamp” is written. Checks the whole story and corrects what it finds, with claude-sonnet-5-6.'
        );
    });
});
