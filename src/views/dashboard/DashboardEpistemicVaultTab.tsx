/**
 * @module views/dashboard/DashboardEpistemicVaultTab
 * Secret Vault tab: secret entries with masks, clue lists, per-scene clue injection,
 * and retroactive clue propagation.
 */

import {
    CheckCircle2,
    EditButton,
    Key,
    Lock,
    Unlock
} from '@/components';
import type { DashboardEpistemicPanelProps } from './dashboardTypes';

type DashboardEpistemicVaultTabProps = Pick<
    DashboardEpistemicPanelProps,
    | 'story'
    | 'setStory'
    | 'retroactivelyInjectClue'
    | 'openEditModal'
>;

export function DashboardEpistemicVaultTab({
    story,
    setStory,
    retroactivelyInjectClue,
    openEditModal
}: DashboardEpistemicVaultTabProps) {
    return (
        <>
                <div className="space-y-3">
                    {!Array.isArray(story.secret_vault) || story.secret_vault.length === 0 ? (
                        <div className="p-8 text-center bg-inset/60 rounded-xl border border-edge-dashed">
                            <p className="text-xs text-ink-500 font-medium">
                                No secret vault entries defined yet.
                            </p>
                            <p className="text-[0.6875rem] text-ink-400 mt-1">
                                Secrets are generated during Story Setup or synchronized from
                                propositions.
                            </p>
                        </div>
                    ) : (
                        (story.secret_vault || []).map((sec, secIdx) => {
                            if (!sec || typeof sec !== 'object') return null;
                            const isRevealed = sec.status === 'revealed';
                            const isSeeded = sec.status === 'seeded';
                            const secretTitle =
                                typeof sec.title === 'string'
                                    ? sec.title
                                    : String(sec.title || `Secret ${secIdx + 1}`);
                            const secretTruth =
                                typeof sec.truth === 'string'
                                    ? sec.truth
                                    : typeof sec.description === 'string'
                                      ? sec.description
                                      : sec.truth != null
                                        ? String(sec.truth)
                                        : '';
                            const categoryLabel = String(sec.category || 'plot_mystery').replace(
                                /_/g,
                                ' '
                            );
                            const revAct =
                                sec.reveal_anchor?.act_number || sec.reveal_target_act || 3;
                            const revSeq =
                                sec.reveal_anchor?.sequence_number ||
                                sec.reveal_target_sequence ||
                                7;
                            const coverStoryObj =
                                sec.cover_story && typeof sec.cover_story === 'object'
                                    ? sec.cover_story
                                    : null;
                            const coverStoryText =
                                typeof sec.cover_story === 'string'
                                    ? sec.cover_story.trim()
                                    : typeof coverStoryObj?.public_belief === 'string'
                                      ? coverStoryObj.public_belief.trim()
                                      : typeof sec.public_cover_story === 'string'
                                        ? sec.public_cover_story.trim()
                                        : '';
                            const characterMasks =
                                coverStoryObj?.character_masks &&
                                typeof coverStoryObj.character_masks === 'object'
                                    ? Object.entries(coverStoryObj.character_masks).filter(
                                          ([, m]) => m != null
                                      )
                                    : [];
                            const clueList = Array.isArray(sec.clue_schedule)
                                ? sec.clue_schedule
                                : Array.isArray(sec.clues)
                                  ? sec.clues
                                  : [];

                            return (
                                <div
                                    key={sec.id || secIdx}
                                    className="bg-inset rounded-lg p-3.5 border border-edge space-y-3"
                                >
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="text-xs font-semibold text-ink-900 font-sans flex items-center gap-1.5">
                                                {secretTitle}
                                            </span>
                                            <span className="px-2 py-0.5 rounded text-[0.625rem] font-mono uppercase bg-mist-100 text-ink-600 border border-edge">
                                                {categoryLabel}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                            {isRevealed ? (
                                                <span className="px-2 py-0.5 rounded-full text-[0.625rem] font-mono uppercase bg-emerald-500/10 text-emerald-700 border border-emerald-500/20 flex items-center gap-1">
                                                    <Unlock size={10} /> Revealed
                                                </span>
                                            ) : isSeeded ? (
                                                <span className="px-2 py-0.5 rounded-full text-[0.625rem] font-mono uppercase bg-sky-500/10 text-sky-700 border border-sky-500/20 flex items-center gap-1">
                                                    <Key size={10} /> Seeded
                                                </span>
                                            ) : (
                                                <span className="px-2 py-0.5 rounded-full text-[0.625rem] font-mono uppercase bg-amber-500/10 text-amber-700 border border-amber-500/20 flex items-center gap-1">
                                                    <Lock size={10} /> Dormant
                                                </span>
                                            )}
                                            <span className="text-[0.625rem] font-mono text-ink-500">
                                                {typeof sec.reveal_book === 'number' && revSeq >= 99
                                                    ? `Held for Book ${sec.reveal_book}`
                                                    : `Reveal: Act ${revAct}, Seq ${revSeq}`}
                                            </span>
                                            <EditButton
                                                title={`Secret "${secretTitle}" Truth`}
                                                value={secretTruth}
                                                onSave={() =>
                                                    openEditModal(
                                                        `Secret "${secretTitle}" Truth`,
                                                        secretTruth,
                                                        (val) => {
                                                            setStory((prev) => {
                                                                const nextVault = (
                                                                    prev.secret_vault || []
                                                                ).map((s, idx) =>
                                                                    idx === secIdx
                                                                        ? { ...s, truth: val }
                                                                        : s
                                                                );
                                                                return {
                                                                    ...prev,
                                                                    secret_vault: nextVault
                                                                };
                                                            });
                                                        }
                                                    )
                                                }
                                            />
                                        </div>
                                    </div>

                                    <div className="space-y-1">
                                        <span className="text-[0.625rem] font-mono uppercase tracking-wider text-ink-400 font-semibold">
                                            Withheld Truth (Sandboxed)
                                        </span>
                                        <p className="text-xs text-ink-800 font-serif leading-relaxed bg-surface/50 p-2.5 rounded border border-edge/60 break-words">
                                            {secretTruth}
                                        </p>
                                    </div>

                                    {(coverStoryText || characterMasks.length > 0) && (
                                        <div className="space-y-1.5">
                                            <span className="text-[0.625rem] font-mono uppercase tracking-wider text-ink-400 font-semibold">
                                                Active Cover Story / Public Assumption
                                            </span>
                                            {coverStoryText && (
                                                <p className="text-xs text-ink-700 font-serif italic bg-surface/30 p-2 rounded border border-edge/40 break-words">
                                                    {coverStoryText}
                                                </p>
                                            )}
                                            {characterMasks.length > 0 && (
                                                <div className="pt-1.5 border-t border-edge/60 space-y-0.5">
                                                    <span className="text-[0.5625rem] font-mono uppercase text-ink-400">
                                                        Character Masks:
                                                    </span>
                                                    {characterMasks.map(([cName, mask]) => {
                                                        const maskSummary =
                                                            typeof mask === 'string'
                                                                ? mask
                                                                : String(
                                                                      mask?.apparent_flaw ||
                                                                          mask?.trait_mask ||
                                                                          mask?.history_mask ||
                                                                          mask?.public_interview_voice ||
                                                                          'Masked trait'
                                                                  );
                                                        return (
                                                            <div
                                                                key={cName}
                                                                className="text-[0.625rem] text-ink-600 font-mono break-words"
                                                            >
                                                                • {cName}: {maskSummary}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {typeof sec.climax_impact === 'string' && sec.climax_impact.trim() && (
                                        <div className="space-y-1">
                                            <span className="text-[0.625rem] font-mono uppercase tracking-wider text-ink-400 font-semibold">
                                                Climax Impact
                                            </span>
                                            <p className="text-xs text-ink-700 font-serif bg-surface/30 p-2 rounded border border-edge/40 break-words">
                                                {sec.climax_impact.trim()}
                                            </p>
                                        </div>
                                    )}

                                    {clueList.length > 0 && (
                                        <div className="space-y-1.5 pt-1">
                                            <span className="text-[0.625rem] font-mono uppercase tracking-wider text-ink-400 font-semibold">
                                                Scheduled Clue Directives &amp; Breadcrumbs:
                                            </span>
                                            <div className="space-y-1">
                                                {clueList.map((clue, cIdx) => {
                                                    if (!clue || typeof clue !== 'object')
                                                        return null;
                                                    const targetSeqNum = Number(
                                                        clue.sequence_number || 2
                                                    );
                                                    const matchedSeqIdx = (
                                                        story.sequences || []
                                                    ).findIndex(
                                                        (sq) => Number(sq.number) === targetSeqNum
                                                    );
                                                    const actualSeqIdx =
                                                        matchedSeqIdx !== -1
                                                            ? matchedSeqIdx
                                                            : targetSeqNum - 1;
                                                    const seqScenes =
                                                        story.scenes?.[String(actualSeqIdx)] || [];
                                                    const hasProseForSeq = seqScenes.some(
                                                        (sc, scIdx) => {
                                                            const sId = `${actualSeqIdx}-${scIdx}`;
                                                            const proseEntry =
                                                                story.prose?.[sId] ||
                                                                (sc?.id
                                                                    ? story.prose?.[sc.id]
                                                                    : null);
                                                            if (
                                                                !proseEntry ||
                                                                typeof proseEntry === 'string'
                                                            ) {
                                                                return Boolean(proseEntry);
                                                            }
                                                            return Boolean(
                                                                proseEntry.final || proseEntry.prose
                                                            );
                                                        }
                                                    );
                                                    const clueDirective = String(
                                                        clue.behavioral_directive ||
                                                            clue.directive ||
                                                            ''
                                                    );

                                                    return (
                                                        <div
                                                            key={clue.id || cIdx}
                                                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs p-2 bg-surface/60 rounded border border-edge"
                                                        >
                                                            <div className="flex items-center gap-2 min-w-0 overflow-hidden">
                                                                <span className="px-1.5 py-0.5 rounded text-[0.625rem] font-mono bg-mist-100 text-ink-600 border border-edge shrink-0">
                                                                    Seq{' '}
                                                                    {Number(
                                                                        clue.sequence_number || 1
                                                                    )}
                                                                </span>
                                                                <span className="text-ink-800 font-serif truncate">
                                                                    &quot;{clueDirective}&quot;
                                                                </span>
                                                            </div>
                                                            <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                                                                {clue.seeded_in_prose ? (
                                                                    <span className="text-[0.625rem] font-mono text-emerald-600 flex items-center gap-1">
                                                                        <CheckCircle2 size={11} />{' '}
                                                                        Seeded in Prose
                                                                    </span>
                                                                ) : (
                                                                    <div className="flex items-center gap-1.5">
                                                                        <span className="text-[0.625rem] font-mono text-ink-400">
                                                                            Pending Draft
                                                                        </span>
                                                                        {hasProseForSeq && (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() =>
                                                                                    retroactivelyInjectClue(
                                                                                        sec.id,
                                                                                        cIdx,
                                                                                        story
                                                                                    )
                                                                                }
                                                                                className="px-2 py-0.5 rounded text-[0.625rem] font-mono font-medium bg-lift hover:bg-lift-hover text-gold-ink border border-edge shadow-xs transition-colors"
                                                                                title="Surgically inject this breadcrumb into existing drafted scene prose for this sequence"
                                                                            >
                                                                                Seed via RSI
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })
                    )}
                </div>
        </>
    );
}
