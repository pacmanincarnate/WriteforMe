/**
 * @module views/structure/StructureView
 * The acts with their sequences (`view === 'structure'`), or one sequence with its scenes
 * (`'sequence_dashboard' | 'chapter_dashboard'`).
 */

import { OutlinePage } from './OutlinePage';
import { SequencePage } from './SequencePage';
import type { StructureViewProps } from './structureViewTypes';

export function StructureView(props: StructureViewProps) {
    const { view, story, selectedSequence } = props;
    if (view === 'structure') return <OutlinePage {...props} />;
    if (view !== 'sequence_dashboard' && view !== 'chapter_dashboard') return null;
    const sequence = selectedSequence === null ? undefined : story.sequences?.[selectedSequence];
    return sequence ? <SequencePage {...props} sequence={sequence} seqIdx={selectedSequence!} /> : null;
}
