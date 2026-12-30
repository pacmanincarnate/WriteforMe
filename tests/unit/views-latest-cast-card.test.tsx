// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LatestCastCard } from '@/views/pipeline/LatestCastCard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const INTERVIEW =
    '**What do you do, and what does a typical day look like for you?**\n\nRollo is sat on the bench opposite the dryers. "I drive the twelve. Nights. You see who a city is at four in the morning."';

describe('LatestCastCard', () => {
    let host: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
    });

    afterEach(() => {
        act(() => root.unmount());
        host.remove();
    });

    it('shows an unrepaired character as a short role, a summary and their own words', () => {
        act(() =>
            root.render(
                <LatestCastCard
                    character={{
                        name: 'Rollo Achebe',
                        role: 'A forty-four-year-old night-bus driver on the 12 route, waiting on his uniform after a shift.',
                        corner_role: 'SUPPORTING_CAST',
                        voice_sample:
                            'What do you do, and what does a typical day look like for you? Rollo is sat on the bench opposite the d...',
                        details: { deep_profile: INTERVIEW }
                    }}
                />
            )
        );
        const text = host.textContent || '';
        expect(text).toContain('Rollo Achebe');
        expect(text).toContain('Supporting');
        expect(text).not.toContain('SUPPORTING_CAST');
        expect(text).toContain('A forty-four-year-old night-bus driver');
        expect(text).toContain('I drive the twelve.');
        expect(text).not.toContain('What do you do');
        expect(text).not.toContain('Role / Archetype');
    });

    it('stays away while there is only a name', () => {
        act(() => root.render(<LatestCastCard character={{ name: 'Rollo Achebe' }} />));
        expect(host.textContent).toBe('');
    });
});
