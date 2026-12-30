/**
 * @module components/modals/CritiqueModal
 * What the reviewer still objects to in a scene that was kept anyway.
 */

import { ReaderDialog } from '@/components/common/ReaderDialog';
import { parseMarkdown } from '@/utils';

export const CRITIQUE_TITLE = 'The reviewer still objects';

export interface CritiqueModalProps {
    isOpen: boolean;
    critique: string;
    onClose: () => void;
}

export function CritiqueModal({ isOpen, critique, onClose }: CritiqueModalProps) {
    if (!isOpen) return null;
    return (
        <ReaderDialog compact label={CRITIQUE_TITLE} noun="scene" title={CRITIQUE_TITLE} onClose={onClose}>
            <div
                className="flex-1 min-w-0 overflow-y-auto px-4 md:px-6 py-4 text-sm leading-relaxed text-ink-800 space-y-3 break-words"
                dangerouslySetInnerHTML={{ __html: parseMarkdown(critique) }}
            />
        </ReaderDialog>
    );
}
