/**
 * @module components/common/SettingRow
 * One setting per row: its name on the left, its control on the right, and under them what it
 * costs or changes, where that is not plain from the name. `SettingGroup` is the card around them.
 */

import React, { createContext, useContext, useId } from 'react';

const HelpId = createContext<string | undefined>(undefined);

/** The id of the help line of the row a control is in, for its `aria-describedby`. */
export const useSettingHelp = (): string | undefined => useContext(HelpId);

export interface SettingRowProps {
    title: string;
    help?: React.ReactNode;
    /** The control. */
    children?: React.ReactNode;
    /** What belongs to the setting and needs the full width. */
    below?: React.ReactNode;
}

export function SettingRow({ title, help, children, below }: SettingRowProps) {
    const helpId = useId();
    return (
        <div className="py-4 space-y-3">
            <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                    <span className="flex-1 basis-40 min-w-0 text-sm font-semibold text-ink-900">
                        {title}
                    </span>
                    <HelpId.Provider value={help ? helpId : undefined}>{children}</HelpId.Provider>
                </div>
                {help && (
                    <p id={helpId} className="text-[0.8125rem] leading-relaxed text-ink-500 max-w-[36rem]">
                        {help}
                    </p>
                )}
            </div>
            {below}
        </div>
    );
}

export interface SettingGroupProps {
    /** Only where the rows do not say by themselves what they are about. */
    title?: string;
    testId?: string;
    children: React.ReactNode;
}

export function SettingGroup({ title, testId, children }: SettingGroupProps) {
    return (
        <section data-testid={testId} className="space-y-2.5">
            {title && <h3 className="px-1 font-serif text-lg font-bold text-ink-900">{title}</h3>}
            <div className="bg-surface px-5 sm:px-6 rounded-2xl border border-edge shadow-sm divide-y divide-edge">
                {children}
            </div>
        </section>
    );
}
