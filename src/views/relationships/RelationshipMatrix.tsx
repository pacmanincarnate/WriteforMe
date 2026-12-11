/**
 * @module views/relationships/RelationshipMatrix
 * Relationship matrix card: view-mode toggle, Mermaid export, grid / list modes, and legend.
 */

import React from 'react';
import { STORAGE_KEYS } from '@/config';
import { exportRelationshipMermaid } from '@/services/export';
import { Heart, Layers } from '@/components';
import type { RelationshipsViewProps } from './relationshipsTypes';

type RelationshipMatrixProps = Pick<
    RelationshipsViewProps,
    | 'story'
    | 'loadedImages'
    | 'matrixView'
    | 'setMatrixView'
    | 'matrixScroll'
    | 'matrixScrollRef'
    | 'measureMatrixScroll'
    | 'selectMatrixRelationship'
    | 'showToast'
>;

export function RelationshipMatrix({
    story,
    loadedImages,
    matrixView,
    setMatrixView,
    matrixScroll,
    matrixScrollRef,
    measureMatrixScroll,
    selectMatrixRelationship,
    showToast,
}: RelationshipMatrixProps) {
    if (!story.cast) return null;

    return (
                    <div className="lg:col-span-2 min-w-0 bg-surface border border-edge rounded-2xl overflow-hidden shadow-sm flex flex-col">
                        <div className="p-5 border-b border-edge bg-inset flex flex-wrap items-center justify-between gap-3">
                            <h3 className="font-bold text-ink-800 flex items-center gap-2 text-xs uppercase tracking-wider font-mono">
                                <Layers size={15} className="text-gold-ink" /> Directional{' '}
                                {matrixView === 'grid' ? 'Grid' : 'List'}
                            </h3>
                            <button
                                type="button"
                                onClick={() => {
                                    const diagram = exportRelationshipMermaid(story);
                                    showToast(
                                        diagram
                                            ? 'Saved the relationship web as a Mermaid diagram (.mmd).'
                                            : 'No relationships to draw yet.',
                                        diagram ? 'success' : 'info'
                                    );
                                }}
                                className="text-xs px-2.5 py-1.5 rounded-lg border border-edge-strong text-ink-700 hover:bg-wash cursor-pointer"
                                title="Save the relationship web as a Mermaid flowchart, to paste into notes or a wiki"
                            >
                                Export Mermaid
                            </button>
                            <div
                                className="inline-flex gap-1 p-1 rounded-lg border border-edge-strong bg-surface"
                                role="group"
                                aria-label="Relationship view"
                            >
                                {(['grid', 'list'] as const).map((mode) => (
                                    <button
                                        key={mode}
                                        type="button"
                                        aria-pressed={matrixView === mode}
                                        onClick={() => {
                                            setMatrixView(mode);
                                            try {
                                                localStorage.setItem(
                                                    STORAGE_KEYS.matrixView,
                                                    mode
                                                );
                                            } catch {
                                                /* Keep the view toggle usable when storage is unavailable. */
                                            }
                                        }}
                                        className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                                            matrixView === mode
                                                ? 'bg-gold-tint text-gold-ink'
                                                : 'text-ink-500 hover:bg-inset'
                                        }`}
                                    >
                                        {mode === 'grid' ? 'Grid' : 'List'}
                                    </button>
                                ))}
                            </div>
                        </div>
                        {matrixView === 'grid' ? (
                            <React.Fragment>
                                <div className="rel-matrix">
                                    <div
                                        ref={matrixScrollRef}
                                        onScroll={measureMatrixScroll}
                                        className="rel-matrix-scroll custom-scrollbar"
                                        data-overflow-ok="the matrix scrolls both ways under pinned names"
                                        tabIndex={0}
                                        role="region"
                                        aria-label="Character relationship grid"
                                        aria-describedby={
                                            matrixScroll.left || matrixScroll.right
                                                ? 'matrix-scroll-hint'
                                                : undefined
                                        }
                                    >
                                        <table>
                                            <thead>
                                                <tr>
                                                    <th
                                                        scope="col"
                                                        className="p-3 text-xs font-bold text-ink-500 uppercase border-b border-edge-strong text-left bg-inset font-mono"
                                                    >
                                                        Source ➔ Target
                                                    </th>
                                                    {story.cast.map((c) => (
                                                        <th
                                                            key={c.name}
                                                            scope="col"
                                                            className="p-3 text-[0.6875rem] font-bold text-ink-700 uppercase border-b border-edge-strong text-center bg-inset font-serif"
                                                        >
                                                            <div className="flex flex-col items-center gap-2">
                                                                <span className="w-8 h-8 rounded-lg overflow-hidden bg-gold-tint border border-gold-edge flex items-center justify-center text-gold-ink shrink-0">
                                                                    {c.id &&
                                                                    loadedImages.portraits?.[
                                                                        c.id
                                                                    ] ? (
                                                                        <img
                                                                            src={
                                                                                loadedImages
                                                                                    .portraits[
                                                                                    c.id
                                                                                ] || ''
                                                                            }
                                                                            alt=""
                                                                            className="w-full h-full object-cover"
                                                                        />
                                                                    ) : (
                                                                        c.name
                                                                            ?.charAt(0)
                                                                            .toUpperCase()
                                                                    )}
                                                                </span>
                                                                <span
                                                                    className="line-clamp-2"
                                                                    title={c.name}
                                                                >
                                                                    {c.name}
                                                                </span>
                                                            </div>
                                                        </th>
                                                    ))}
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {story.cast.map((fromChar) => (
                                                    <tr
                                                        key={fromChar.name}
                                                        className="border-b border-edge-soft hover:bg-inset/60 transition-colors"
                                                    >
                                                        <th
                                                            scope="row"
                                                            className="p-3 font-bold text-left text-xs text-ink-900 bg-inset border-b border-edge-strong font-serif"
                                                        >
                                                            <span
                                                                className="line-clamp-2"
                                                                title={fromChar.name}
                                                            >
                                                                {fromChar.name}
                                                            </span>
                                                        </th>
                                                        {story.cast?.map((toChar) => {
                                                            const isSelf =
                                                                fromChar.name === toChar.name;
                                                            const relKey = `${fromChar.name}->${toChar.name}`;
                                                            const rel =
                                                                story.relationships?.[relKey];

                                                            if (isSelf) {
                                                                return (
                                                                    <td
                                                                        key={toChar.name}
                                                                        className="p-3 text-center bg-inset border-b border-edge text-xs text-ink-500 font-mono italic select-none"
                                                                    >
                                                                        Self
                                                                    </td>
                                                                );
                                                            }

                                                            return (
                                                                <td
                                                                    key={toChar.name}
                                                                    onClick={() =>
                                                                        selectMatrixRelationship(
                                                                            fromChar,
                                                                            toChar
                                                                        )
                                                                    }
                                                                    onKeyDown={(event) => {
                                                                        if (
                                                                            event.target ===
                                                                                event.currentTarget &&
                                                                            (event.key ===
                                                                                'Enter' ||
                                                                                event.key === ' ')
                                                                        ) {
                                                                            event.preventDefault();
                                                                            selectMatrixRelationship(
                                                                                fromChar,
                                                                                toChar
                                                                            );
                                                                        }
                                                                    }}
                                                                    tabIndex={
                                                                        rel?.current ? 0 : undefined
                                                                    }
                                                                    title={
                                                                        rel?.current ||
                                                                        `Set arc: ${fromChar.name} to ${toChar.name}`
                                                                    }
                                                                    className={`p-3 text-center text-xs cursor-pointer border-b border-edge transition-colors hover:bg-inset ${
                                                                        rel?.current
                                                                            ? 'text-ink-900 bg-gold-tint font-medium'
                                                                            : 'text-ink-400 hover:text-ink-700 italic'
                                                                    }`}
                                                                >
                                                                    {rel?.current ? (
                                                                        <div className="flex flex-col items-center gap-1 group/cell">
                                                                            <span
                                                                                className="line-clamp-2 text-[0.6875rem] font-medium text-ink-800"
                                                                                title={rel.current}
                                                                            >
                                                                                {rel.current}
                                                                            </span>
                                                                            <Heart
                                                                                size={10}
                                                                                className="text-gold-ink opacity-40 group-hover/cell:opacity-100 transition-opacity"
                                                                            />
                                                                        </div>
                                                                    ) : (
                                                                        <button
                                                                            type="button"
                                                                            className="px-2 py-1 rounded-lg text-xs font-medium text-ink-500 hover:text-gold-ink hover:bg-wash transition-colors"
                                                                            onClick={(event) => {
                                                                                event.stopPropagation();
                                                                                selectMatrixRelationship(
                                                                                    fromChar,
                                                                                    toChar
                                                                                );
                                                                            }}
                                                                        >
                                                                            + Set arc
                                                                        </button>
                                                                    )}
                                                                </td>
                                                            );
                                                        })}
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                    <div
                                        aria-hidden="true"
                                        className="rel-matrix-fade rel-matrix-fade-left"
                                        hidden={!matrixScroll.left}
                                    />
                                    <div
                                        aria-hidden="true"
                                        className="rel-matrix-fade rel-matrix-fade-right"
                                        hidden={!matrixScroll.right}
                                    />
                                </div>
                                {(matrixScroll.left || matrixScroll.right) && (
                                    <p
                                        id="matrix-scroll-hint"
                                        className="px-5 py-2 text-xs text-ink-400"
                                    >
                                        Scroll sideways to see more characters
                                    </p>
                                )}
                            </React.Fragment>
                        ) : (
                            <div className="p-5 space-y-5">
                                {story.cast.map((fromChar) => (
                                    <section key={fromChar.name} className="space-y-2">
                                        <h4 className="text-sm font-bold font-serif text-ink-900 break-words">
                                            {fromChar.name}{' '}
                                            <span className="text-ink-400">➔</span>
                                        </h4>
                                        <div className="border border-edge rounded-xl overflow-hidden divide-y divide-edge">
                                            {story.cast
                                                ?.filter((toChar) => toChar.name !== fromChar.name)
                                                .map((toChar) => {
                                                    const rel =
                                                        story.relationships?.[
                                                            `${fromChar.name}->${toChar.name}`
                                                        ];
                                                    const trust = Math.min(
                                                        10,
                                                        Math.max(
                                                            1,
                                                            parseInt(
                                                                String(rel?.trust_level ?? ''),
                                                                10
                                                            ) || 5
                                                        )
                                                    );
                                                    return (
                                                        <div
                                                            key={toChar.name}
                                                            role="button"
                                                            tabIndex={0}
                                                            onClick={() =>
                                                                selectMatrixRelationship(
                                                                    fromChar,
                                                                    toChar
                                                                )
                                                            }
                                                            onKeyDown={(event) => {
                                                                if (
                                                                    event.target ===
                                                                        event.currentTarget &&
                                                                    (event.key === 'Enter' ||
                                                                        event.key === ' ')
                                                                ) {
                                                                    event.preventDefault();
                                                                    selectMatrixRelationship(
                                                                        fromChar,
                                                                        toChar
                                                                    );
                                                                }
                                                            }}
                                                            aria-label={`${fromChar.name} to ${toChar.name}: ${rel?.current || 'Set arc'}`}
                                                            className="flex flex-wrap items-center gap-3 p-3 cursor-pointer hover:bg-inset focus-visible:bg-inset text-left"
                                                        >
                                                            <span className="w-10 h-10 rounded-xl bg-gold-tint border border-gold-edge flex items-center justify-center text-gold-ink font-serif font-bold overflow-hidden shrink-0">
                                                                {toChar.id &&
                                                                loadedImages.portraits?.[
                                                                    toChar.id
                                                                ] ? (
                                                                    <img
                                                                        src={
                                                                            loadedImages
                                                                                .portraits[
                                                                                toChar.id
                                                                            ] || ''
                                                                        }
                                                                        alt=""
                                                                        className="w-full h-full object-cover"
                                                                    />
                                                                ) : (
                                                                    toChar.name
                                                                        ?.charAt(0)
                                                                        .toUpperCase()
                                                                )}
                                                            </span>
                                                            <div className="flex-1 min-w-0">
                                                                <div className="text-xs font-bold text-ink-900 break-words">
                                                                    {toChar.name}
                                                                </div>
                                                                <p
                                                                    className="text-xs text-ink-600 break-words"
                                                                    title={rel?.current || ''}
                                                                >
                                                                    {rel?.current ||
                                                                        'No current dynamic defined.'}
                                                                </p>
                                                            </div>
                                                            <span
                                                                role="meter"
                                                                aria-label="Trust level"
                                                                aria-valuemin={0}
                                                                aria-valuemax={10}
                                                                aria-valuenow={
                                                                    rel?.current ? trust : 0
                                                                }
                                                                aria-valuetext={
                                                                    rel?.current
                                                                        ? `${trust} out of 10`
                                                                        : 'Not defined'
                                                                }
                                                                title={
                                                                    rel?.current
                                                                        ? `Trust: ${trust}/10`
                                                                        : 'Trust not defined'
                                                                }
                                                                className="flex items-center gap-1 shrink-0"
                                                            >
                                                                {[1, 2, 3, 4, 5].map((dot) => (
                                                                    <span
                                                                        key={dot}
                                                                        aria-hidden="true"
                                                                        className={`w-2 h-2 rounded-full border ${
                                                                            rel?.current &&
                                                                            dot <=
                                                                                Math.ceil(trust / 2)
                                                                                ? 'bg-gold-tint border-gold-edge'
                                                                                : 'bg-surface border-edge-strong'
                                                                        }`}
                                                                    />
                                                                ))}
                                                            </span>
                                                            {!rel?.current && (
                                                                <button
                                                                    type="button"
                                                                    onClick={(event) => {
                                                                        event.stopPropagation();
                                                                        selectMatrixRelationship(
                                                                            fromChar,
                                                                            toChar
                                                                        );
                                                                    }}
                                                                    className="px-3 py-1.5 min-h-[2.25rem] rounded-lg border border-gold-edge bg-gold-tint text-gold-ink text-xs font-semibold shrink-0"
                                                                >
                                                                    Set arc
                                                                </button>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                        </div>
                                    </section>
                                ))}
                            </div>
                        )}
                        <div className="p-4 border-t border-edge-strong bg-inset flex gap-4 text-xs text-ink-500 font-mono">
                            <div className="flex items-center gap-1.5">
                                <span className="w-2.5 h-2.5 rounded bg-gold-tint border border-gold-edge inline-block" />{' '}
                                Established
                            </div>
                            <div className="flex items-center gap-1.5">
                                <span className="w-2.5 h-2.5 rounded bg-surface border border-edge-strong inline-block" />{' '}
                                Not Defined
                            </div>
                            <div className="flex items-center gap-1.5">
                                <span className="w-2.5 h-2.5 rounded bg-mist-100 border border-edge-strong inline-block" />{' '}
                                Diagonal (Self)
                            </div>
                        </div>
                    </div>
    );
}
