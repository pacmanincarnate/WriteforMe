/**
 * @module domain/story/setupSummary
 * One line for the closed More Options on New Story: what was picked there, or, while everything is
 * as it comes, the main things that can be picked.
 */

export interface SetupPicks {
    /** Names of the picks that differ from how New Story opens; '' for the rest. */
    writingMode: string;
    storyForm: string;
    authorNote: boolean;
    series: string;
    content: string;
    documents: number;
}

export const SETUP_OPTION_NAMES = 'Writing mode, series, content dial, lore';

export function describeSetupPicks(picks: SetupPicks): string {
    const parts = [
        picks.writingMode,
        picks.storyForm,
        picks.authorNote ? "Author's note" : '',
        picks.series,
        picks.content,
        picks.documents > 0 ? `${picks.documents} document${picks.documents === 1 ? '' : 's'}` : ''
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(' · ') : SETUP_OPTION_NAMES;
}
