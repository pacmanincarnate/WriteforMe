/**
 * @module views/writer/SlopAuditDrawer
 * The slop audit of the open scene: its button, which counts only what the text should not keep,
 * and the drawer with those hits. Smaller notes and the words the author allowed stay folded.
 */

import { useEffect, useRef } from 'react';
import { ChevronRight, Loader2, X } from '@/components';
import { groupSlopHits, type SlopHitGroup } from '@/domain/slop';
import type { SlopAuditReport, SlopHit } from '@/types/slop';
import type { WriterViewProps } from './writerTypes';

/** Habits of the whole passage: there is no word in them that an author could allow. */
const STRUCTURAL_SLOP_IDS = new Set([
    'not_x_but_y',
    'triad',
    'em_dash',
    'smart_quotes',
    'echo_chamber',
    'punctuation_collapse',
    'question_free_dialogue',
    'dialogue_ping_pong',
    'dialogue_echo'
]);

const BUTTON_ID = 'slop-audit-button';

const SMALL_BUTTON =
    'min-h-11 md:min-h-0 px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer';

interface SlopAuditButtonProps {
    audit: SlopAuditReport | null;
    allowlist: readonly string[] | undefined;
    isOpen: boolean;
    onToggle: () => void;
}

export function SlopAuditButton({ audit, allowlist, isOpen, onToggle }: SlopAuditButtonProps) {
    const { main, minor } = groupSlopHits(audit);
    if (!main.length && !minor.length && !allowlist?.length) return null;
    return (
        <button
            type="button"
            id={BUTTON_ID}
            data-testid="writer-slop-badge"
            aria-expanded={isOpen}
            onClick={onToggle}
            className={`px-2.5 py-1 min-h-11 md:min-h-0 rounded-lg text-xs font-bold border transition-all cursor-pointer active:scale-95 whitespace-nowrap ${
                main.length > 0
                    ? 'bg-blush-tint border-blush-edge text-blush-700 hover:bg-blush-tint-strong'
                    : 'bg-surface hover:bg-lift border-edge-strong hover:border-gold/50 text-ink-800'
            }`}
        >
            Slop audit{main.length > 0 && ` · ${main.length}`}
        </button>
    );
}

/** The sentence with the words marked, or nothing for a habit of the whole passage. */
function HitText({ hit }: { hit: SlopHit }) {
    const at = hit.match ? hit.sentence.indexOf(hit.match) : -1;
    if (at < 0 && STRUCTURAL_SLOP_IDS.has(hit.categoryId)) return null;
    return (
        <p className="font-serif text-sm text-ink-700 leading-snug break-words">
            {at < 0 ? (
                <strong className="text-ink-900">{hit.match}</strong>
            ) : (
                <>
                    {hit.sentence.slice(0, at)}
                    <mark className="bg-gold-tint text-ink-900 font-bold rounded px-0.5">{hit.match}</mark>
                    {hit.sentence.slice(at + hit.match.length)}
                </>
            )}
        </p>
    );
}

function HitList({ hits, onAllow }: { hits: SlopHit[]; onAllow: (term: string) => void }) {
    return (
        <ul className="divide-y divide-edge">
            {hits.map((hit) => (
                <li key={`${hit.categoryId}-${hit.start}-${hit.match}`} className="py-2.5 flex items-start gap-3">
                    <div className="min-w-0 flex-1 space-y-0.5">
                        <HitText hit={hit} />
                        <p className="text-xs text-ink-600">{hit.categoryTitle || hit.categoryId}</p>
                    </div>
                    {hit.match && !STRUCTURAL_SLOP_IDS.has(hit.categoryId) && (
                        <button
                            type="button"
                            data-testid="slop-allow-btn"
                            onClick={() => onAllow(hit.match)}
                            aria-label={`Allow “${hit.match}” in this story`}
                            className={`${SMALL_BUTTON} text-ink-600 hover:text-ink-900 hover:bg-lift`}
                        >
                            Allow
                        </button>
                    )}
                </li>
            ))}
        </ul>
    );
}

function Folded({ label, isOpen, children }: { label: string; isOpen?: boolean; children: React.ReactNode }) {
    return (
        <details open={isOpen} className="group border-t border-edge">
            <summary className="list-none [&::-webkit-details-marker]:hidden min-h-11 flex items-center gap-1.5 text-xs font-bold text-ink-600 hover:text-ink-900 cursor-pointer">
                <ChevronRight size={13} aria-hidden="true" className="transition-transform group-open:rotate-90" />
                {label}
            </summary>
            {children}
        </details>
    );
}

type SlopAuditDrawerProps = Pick<
    WriterViewProps,
    | 'story'
    | 'isRunningManualSlopClean'
    | 'writerSlopAudit'
    | 'slopAuditDrawerOpen'
    | 'setSlopAuditDrawerOpen'
    | 'handleRunManualSlopClean'
    | 'handleAddStoryAllowlistItem'
    | 'handleRemoveStoryAllowlistItem'
> & {
    selectedSequence: number;
    selectedScene: number;
};

export function SlopAuditDrawer(props: SlopAuditDrawerProps) {
    return props.slopAuditDrawerOpen && props.writerSlopAudit ? <OpenDrawer {...props} /> : null;
}

function OpenDrawer({
    selectedSequence,
    selectedScene,
    story,
    isRunningManualSlopClean,
    writerSlopAudit,
    setSlopAuditDrawerOpen,
    handleRunManualSlopClean,
    handleAddStoryAllowlistItem,
    handleRemoveStoryAllowlistItem
}: SlopAuditDrawerProps) {
    const { main, minor } = groupSlopHits(writerSlopAudit);
    const allowlist = Array.isArray(story?.slop_allowlist) ? story.slop_allowlist : [];

    // Allowing a word takes its row away, and the focused button with it.
    const drawerRef = useRef<HTMLDivElement | null>(null);
    useEffect(() => {
        if (document.activeElement === document.body) drawerRef.current?.focus({ preventScroll: true });
    }, [allowlist.length]);

    const close = () => {
        setSlopAuditDrawerOpen(false);
        document.getElementById(BUTTON_ID)?.focus({ preventScroll: true });
    };

    const fixButton = (group: SlopHitGroup, count: number) => (
        <button
            type="button"
            onClick={() => void handleRunManualSlopClean(selectedSequence, selectedScene, group)}
            disabled={isRunningManualSlopClean}
            className={`${SMALL_BUTTON} flex items-center gap-1.5 disabled:opacity-45 ${
                group === 'main'
                    ? 'bg-btn hover:bg-btn-hover text-btn-ink'
                    : 'bg-surface hover:bg-lift border border-edge-strong text-ink-800'
            }`}
        >
            {isRunningManualSlopClean && <Loader2 size={12} className="animate-spin" />}
            {isRunningManualSlopClean ? 'Rewriting' : `Rewrite ${count === 1 ? 'it' : `all ${count}`}`}
        </button>
    );

    return (
        <div
            ref={drawerRef}
            tabIndex={-1}
            data-testid="writer-slop-drawer"
            className="outline-none border-b border-edge bg-wash px-4 sm:px-6 py-2 animate-fade-in"
        >
            <div className="min-h-11 flex items-center gap-2">
                <h3 className="flex-1 min-w-0 text-sm font-semibold text-ink-900">
                    {main.length + minor.length > 0 ? 'Slop audit' : 'Nothing to fix'}
                </h3>
                {main.length > 0 && fixButton('main', main.length)}
                <button
                    type="button"
                    onClick={close}
                    className="w-11 h-11 md:w-8 md:h-8 -mr-2 flex items-center justify-center shrink-0 text-ink-600 hover:text-ink-900 cursor-pointer"
                    aria-label="Close"
                >
                    <X size={16} />
                </button>
            </div>
            {main.length > 0 && <HitList hits={main} onAllow={handleAddStoryAllowlistItem} />}
            {minor.length > 0 && (
                <Folded
                    label={`${minor.length} smaller ${minor.length === 1 ? 'note' : 'notes'}`}
                    isOpen={main.length === 0}
                >
                    {fixButton('minor', minor.length)}
                    <HitList hits={minor} onAllow={handleAddStoryAllowlistItem} />
                </Folded>
            )}
            {allowlist.length > 0 && (
                <Folded label={`${allowlist.length} allowed in this story`}>
                    <div className="flex flex-wrap gap-1.5 pb-3">
                        {allowlist.map((term, index) => (
                            <button
                                key={`${term}-${index}`}
                                type="button"
                                onClick={() => handleRemoveStoryAllowlistItem(term)}
                                aria-label={`Stop allowing “${term}”`}
                                className={`${SMALL_BUTTON} inline-flex items-center gap-1.5 bg-surface hover:bg-lift border border-edge-strong text-ink-700`}
                            >
                                {term}
                                <X size={11} aria-hidden="true" />
                            </button>
                        ))}
                    </div>
                </Folded>
            )}
        </div>
    );
}
