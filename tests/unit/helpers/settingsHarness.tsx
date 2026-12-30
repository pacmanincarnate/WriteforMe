import { act, useState, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export type SettingsValues = Record<string, unknown>;

/**
 * A settings tab with working setters: a prop `foo` in `initial` gets a `setFoo` that changes it,
 * so a test does what the author does and reads what is on screen.
 */
export function mountSettings<Props extends object>(Tab: ComponentType<Props>, initial: SettingsValues) {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    let values = initial;

    function Harness() {
        const [state, setState] = useState(initial);
        values = state;
        const setters = Object.fromEntries(
            Object.keys(initial)
                .filter((key) => typeof initial[key] !== 'function')
                .map((key) => [
                    `set${key[0].toUpperCase()}${key.slice(1)}`,
                    (next: unknown) =>
                        setState((prev) => ({
                            ...prev,
                            [key]:
                                typeof next === 'function'
                                    ? (next as (v: unknown) => unknown)(prev[key])
                                    : next
                        }))
                ])
        );
        return <Tab {...({ ...setters, ...state } as unknown as Props)} />;
    }
    act(() => root.render(<Harness />));

    const labelled = <T extends Element>(name: string): T | null =>
        host.querySelector<T>(`[aria-label="${name}"]`);
    return {
        host,
        values: () => values,
        labelled,
        button: (text: string) =>
            [...host.querySelectorAll('button')].find(
                (b) => b.textContent?.trim() === text
            ) as HTMLButtonElement,
        pick: (name: string, value: string) => {
            const select = labelled<HTMLSelectElement>(name)!;
            act(() => {
                select.value = value;
                select.dispatchEvent(new Event('change', { bubbles: true }));
            });
        },
        type: (field: HTMLInputElement | HTMLTextAreaElement, value: string) =>
            act(() => {
                Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')?.set?.call(
                    field,
                    value
                );
                field.dispatchEvent(new Event('input', { bubbles: true }));
            }),
        unmount: () => {
            act(() => root.unmount());
            host.remove();
        }
    };
}
