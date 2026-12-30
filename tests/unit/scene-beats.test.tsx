import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { sceneBeats } from '@/domain/story';
import { SceneBeats } from '@/views/writer/SceneBeats';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const BEATS = [
    {
        initiator: 'Nora',
        reactor: 'Tomas',
        action: 'She turns the ledger round.',
        reaction: 'He reads it twice.',
        beat_structure: { pivot: 'The figure is his.' },
        power_shift: 'Nora',
        epistemic_boundaries: { hidden: 'x' }
    },
    { number: 2, beat_type: 'DRAMATIC', action: '', reaction: '', tactic: '', valence: 0 },
    {
        reactor: '—',
        reaction: '—',
        anchor: '—',
        tactic: 'Stall',
        participants: 'Ida',
        description: 'The lamp goes out.'
    }
];

describe('the beats of an older plan', () => {
    let host: HTMLDivElement;
    let root: Root;
    beforeEach(() => {
        host = document.body.appendChild(document.createElement('div'));
        root = createRoot(host);
    });
    afterEach(() => {
        act(() => root.unmount());
        host.remove();
    });

    it('read as who, what and what came of it, without the ones never filled in', () => {
        expect(sceneBeats(BEATS)).toEqual([
            {
                index: 0,
                heading: 'Nora and Tomas',
                text: 'She turns the ledger round.',
                notes: [
                    { label: 'Reaction', text: 'He reads it twice.' },
                    { label: 'Turning point', text: 'The figure is his.' },
                    { label: 'Who gains', text: 'Nora' }
                ]
            },
            {
                index: 2,
                heading: '',
                text: 'The lamp goes out.',
                notes: [
                    { label: 'Also there', text: 'Ida' },
                    { label: 'Tactic', text: 'Stall' }
                ]
            }
        ]);
        expect(sceneBeats(undefined)).toEqual([]);
    });

    it('are read-only, and only their pictures can be deleted', () => {
        const onDeletePicture = vi.fn();
        const draw = (beats: unknown) =>
            act(() =>
                root.render(
                    <SceneBeats
                        beats={beats}
                        pictureOf={(index) => (index === 2 ? 'data:image/png;base64,x' : undefined)}
                        onDeletePicture={onDeletePicture}
                    />
                )
            );
        draw(BEATS);
        expect(host.textContent).toContain('She turns the ledger round.');
        const buttons = [...host.querySelectorAll('button')];
        expect(buttons.map((button) => button.title)).toEqual(['Delete the illustration of beat 2']);
        act(() => buttons[0].click());
        expect(onDeletePicture).toHaveBeenCalledWith(2);
        draw([]);
        expect(host.textContent).toBe('');
    });
});
