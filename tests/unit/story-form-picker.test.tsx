import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { STORY_FORM_BANK, STORY_FORM_TITLE } from '@/config';
import { StoryFormField } from '@/views/setup/StoryFormPicker';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function mount(value: string, onChange: (id: string) => void) {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root!.render(<StoryFormField value={value} onChange={onChange} />));
}

const click = (el: Element | null | undefined) =>
    act(() => {
        el!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

const trigger = () => document.querySelector('[data-testid="story-form-trigger"]');
const dialog = () => document.querySelector('.story-form-dialog');
const listButton = (name: string) =>
    [...(dialog()?.querySelectorAll('nav button') ?? [])].find((b) =>
        b.textContent?.startsWith(name)
    );

afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
});

describe('StoryFormField', () => {
    it('defaults to Automatic until another form is picked', () => {
        mount('', () => {});
        expect(trigger()?.textContent).toBe(`${STORY_FORM_TITLE}: Automatic`);
        expect(dialog()).toBeNull();
    });

    it('lists the whole bank and shows the acts and beats of the form in hand', () => {
        mount('eight_sequence', () => {});
        click(trigger());
        expect(dialog()?.querySelectorAll('nav button').length).toBe(STORY_FORM_BANK.length + 1);
        expect(listButton('Eight Sequences')?.getAttribute('aria-current')).toBe('true');

        click(listButton('Kishōtenketsu'));
        expect(listButton('Kishōtenketsu')?.getAttribute('aria-current')).toBe('true');
        expect([...dialog()!.querySelectorAll('h4')].map((h) => h.textContent)).toEqual([
            'Ki',
            'Shō',
            'Ten',
            'Ketsu'
        ]);
        expect(dialog()!.querySelectorAll('ol li').length).toBe(4);
    });

    it('hands back the picked id and closes; Eight Sequences returns eight_sequence', () => {
        const picked: string[] = [];
        mount('mystery', (id) => picked.push(id));
        expect(trigger()?.textContent).toBe(`${STORY_FORM_TITLE}: Mystery`);

        click(trigger());
        click(listButton('Thriller'));
        click(dialog()?.querySelector('[data-testid="story-form-use"]'));
        expect(picked).toEqual(['thriller']);
        expect(dialog()).toBeNull();

        click(trigger());
        click(listButton('Eight Sequences'));
        click(dialog()?.querySelector('[data-testid="story-form-use"]'));
        expect(picked).toEqual(['thriller', 'eight_sequence']);
    });

    it('is one tab stop that the arrow keys move through, and Enter picks', () => {
        const picked: string[] = [];
        mount('eight_sequence', (id) => picked.push(id));
        click(trigger());
        const rows = () => [...dialog()!.querySelectorAll<HTMLElement>('nav button')];
        expect(rows().filter((row) => row.tabIndex === 0).length).toBe(1);
        const key = (el: Element, name: string) =>
            act(() => {
                el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
            });
        // Row 0 leaves the pick to the outline; row 1 is the default form the story has now.
        key(rows()[1], 'ArrowDown');
        expect(rows()[2].getAttribute('aria-current')).toBe('true');
        expect(document.activeElement).toBe(rows()[2]);
        // The mark stays on the form the story has, wherever the reader has moved to.
        expect(rows()[1].querySelector('[aria-label="Picked"]')).not.toBeNull();
        expect(rows()[2].querySelector('[aria-label="Picked"]')).toBeNull();
        key(rows()[2], 'Enter');
        expect(picked).toEqual(['three_act']);
    });

    it('shows the default form in plain words, not planner guidance', () => {
        mount('eight_sequence', () => {});
        click(trigger());
        expect([...dialog()!.querySelectorAll('h4')].map((h) => h.textContent)).toEqual([
            'Setup',
            'Confrontation',
            'Resolution'
        ]);
        expect(dialog()!.textContent).not.toContain('micro-arc');
    });

    it('can leave the pick to the outline', () => {
        const picked: string[] = [];
        mount('', (id) => picked.push(id));
        click(trigger());
        click(listButton('Automatic'));
        expect(dialog()!.querySelectorAll('ol').length).toBe(0);
        const use = dialog()?.querySelector('[data-testid="story-form-use"]');
        expect(use?.textContent).toBe('Use Automatic');
        click(use);
        expect(picked).toEqual(['auto']);
    });

    it('names the outline as the picker when the field holds auto', () => {
        mount('auto', () => {});
        expect(trigger()?.textContent).toBe(`${STORY_FORM_TITLE}: Automatic`);
    });

    it('closing without picking changes nothing', () => {
        const picked: string[] = [];
        mount('', (id) => picked.push(id));
        click(trigger());
        click(listButton('Tragedy'));
        click(dialog()?.querySelector('button[aria-label="Close"]'));
        expect(dialog()).toBeNull();
        expect(picked).toEqual([]);
    });
});
