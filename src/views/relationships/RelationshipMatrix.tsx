/**
 * @module views/relationships/RelationshipMatrix
 * The card a pair is chosen from: grid or list, and the web saved as a diagram.
 */

import { STORAGE_KEYS } from '@/config';
import { exportRelationshipMermaid } from '@/services/export';
import { ChoiceBar, Download } from '@/components';
import { RelationshipGrid } from './RelationshipGrid';
import { RelationshipList } from './RelationshipList';
import type { RelationshipPickerProps, RelationshipsViewProps } from './relationshipsTypes';

type RelationshipMatrixProps = RelationshipPickerProps &
    Pick<
        RelationshipsViewProps,
        | 'story'
        | 'matrixView'
        | 'setMatrixView'
        | 'matrixScroll'
        | 'matrixScrollRef'
        | 'measureMatrixScroll'
        | 'showToast'
    >;

const LAYOUTS = [
    { value: 'grid', label: 'Grid' },
    { value: 'list', label: 'List' }
];

export function RelationshipMatrix({
    story,
    matrixView,
    setMatrixView,
    matrixScroll,
    matrixScrollRef,
    measureMatrixScroll,
    showToast,
    ...picker
}: RelationshipMatrixProps) {
    const chooseLayout = (layout: string) => {
        setMatrixView(layout);
        try {
            localStorage.setItem(STORAGE_KEYS.matrixView, layout);
        } catch {
            /* The choice still holds for this visit when storage is unavailable. */
        }
    };
    const saveDiagram = () => {
        const saved = exportRelationshipMermaid(story);
        showToast(
            saved ? 'Saved the relationships as a Mermaid diagram' : 'No relationships to draw yet',
            saved ? 'success' : 'info'
        );
    };

    return (
        <div
            className={`${picker.shown ? 'lg:col-span-2' : 'lg:col-span-3'} min-w-0 bg-surface border border-edge rounded-2xl overflow-hidden shadow-sm`}
        >
            <div className="p-4 border-b border-edge flex flex-wrap items-center justify-between gap-3">
                <ChoiceBar
                    name="Layout"
                    size="sm"
                    value={matrixView === 'grid' ? 'grid' : 'list'}
                    options={LAYOUTS}
                    onChange={chooseLayout}
                />
                <button
                    type="button"
                    onClick={saveDiagram}
                    className="text-xs font-semibold text-ink-600 hover:text-ink-900 flex items-center gap-1.5 min-h-11 md:min-h-0"
                >
                    <Download size={13} /> Save as diagram (.mmd)
                </button>
            </div>
            {matrixView === 'grid' ? (
                <RelationshipGrid
                    {...picker}
                    scroll={matrixScroll}
                    scrollRef={matrixScrollRef}
                    onScroll={measureMatrixScroll}
                />
            ) : (
                <RelationshipList {...picker} />
            )}
        </div>
    );
}
