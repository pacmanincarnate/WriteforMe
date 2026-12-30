/**
 * @module views/dashboard/WhoKnowsWhat
 * The facts of the story at one scene, each with who knows or believes what about it.
 */

import { useMemo, useState } from 'react';
import { ChevronRight, EditButton, MenuField, Search, Plus } from '@/components';
import {
    READER_ID,
    buildKnownFacts,
    castChoices,
    latestWrittenScene,
    sceneChoices,
    type ContinuityStoryState,
    type KnownFact
} from '@/domain/continuity';
import type { FactEditors } from '@/hooks/useFactEditors';

interface WhoKnowsWhatProps {
    story: ContinuityStoryState;
    editors: FactEditors;
    /** Some step is running, and may be writing beliefs of its own. */
    isBusy: boolean;
    isInspectorMode: boolean;
}

/** As many as fit a few screens; the rest are one press away. */
const FIRST = 12;

const QUIET_BUTTON =
    'min-h-11 md:min-h-0 px-3 py-1.5 rounded-lg border border-edge-strong bg-surface hover:bg-wash text-xs font-semibold text-ink-800 transition-colors disabled:opacity-50';

/** "Jo, Ida and Hubert"; of a crowd the first three. */
function inWords(names: string[]): string {
    if (names.length < 2) return names.join('');
    const rest = names.length - 3;
    const [last, start] = rest > 1 ? [`${rest} others`, names.slice(0, 3)] : [names.at(-1), names.slice(0, -1)];
    return `${start.join(', ')} and ${last}`;
}

/** Keeps "it" and scene numbers from standing alone on the next line. */
const unbroken = (words: string): string => words.replace(/ (it\b|\d)/g, '\u00a0$1');

/** The icons are small beside text; on a phone the area around them takes the touch. */
const TOUCH = 'shrink-0 max-md:w-11 max-md:h-11 max-md:-my-3';

type FactProps = { known: KnownFact; at: string } & Omit<WhoKnowsWhatProps, 'story'>;

function Fact({ known, at, editors, isBusy, isInspectorMode }: FactProps) {
    const { fact } = known;
    return (
        <li className="py-4 first:pt-0 last:pb-0">
            <div className="flex items-start gap-1">
                <p className="min-w-0 flex-1 text-sm text-ink-900 font-serif leading-relaxed break-words">{known.text}</p>
                <button
                    type="button"
                    title="Add who knows"
                    aria-label={`Add who knows: ${known.text}`}
                    disabled={isBusy}
                    onClick={() => editors.editBelief(known, at)}
                    className={`w-5 h-5 flex items-center justify-center rounded text-ink-400 hover:text-ember-800 hover:bg-ember-tint-strong transition-colors disabled:opacity-40 disabled:pointer-events-none ${TOUCH}`}
                >
                    <Plus size={12} />
                </button>
                {!known.isFromArc && (
                    <EditButton
                        title={known.secretId ? 'secret' : 'fact'}
                        about={known.text}
                        disabled={isBusy}
                        onSave={() => editors.editFact(known)}
                        className={`${TOUCH} max-md:-mr-3`}
                    />
                )}
            </div>
            {(known.truth || known.when) && (
                <p className="text-xs text-ink-500">
                    {known.truth && (
                        <span className={`font-semibold ${fact.objective_truth === 'FALSE' ? 'text-blush-700' : 'text-ink-700'}`}>
                            {known.truth}
                        </span>
                    )}
                    {known.truth && known.when && ' · '}
                    {known.when}
                </p>
            )}
            {isInspectorMode && (
                <p className="font-mono text-xs text-ink-500 break-all">
                    {fact.id}: {fact.subject_id} {fact.predicate} {fact.object_id}
                </p>
            )}
            {known.holders.length > 0 && (
                <ul className="mt-1 -mx-2">
                    {known.holders.map((group) => (
                        <li key={group.people[0].belief.holder_id}>
                            <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => editors.editBelief(known, at, group)}
                                className="w-full min-h-11 md:min-h-0 px-2 py-1 flex items-center gap-2 rounded-lg text-left text-sm text-ink-800 leading-relaxed enabled:hover:bg-wash transition-colors"
                            >
                                <span className="min-w-0 flex-1 break-words">
                                    <span className="font-semibold text-ink-900">
                                        {inWords(group.people.map(({ name }) => name))}
                                    </span>{' '}
                                    {unbroken(group.stance)}
                                    {group.how && <span className="text-xs text-ink-500"> · {unbroken(group.how)}</span>}
                                    {isInspectorMode && (
                                        <span className="font-mono text-xs text-ink-500">
                                            {' '}
                                            {group.people[0].belief.stance}{' '}
                                            {Math.round((group.people[0].belief.confidence ?? 1) * 100)}%
                                        </span>
                                    )}
                                </span>
                                <ChevronRight size={14} aria-hidden="true" className="shrink-0 text-ink-400" />
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            {known.fooled.length > 0 && (
                <p className="mt-1 text-sm text-plum-700">The reader knows better than {inWords(known.fooled)}</p>
            )}
        </li>
    );
}

export function WhoKnowsWhat({ story, editors, isBusy, isInspectorMode }: WhoKnowsWhatProps) {
    const [picked, setPicked] = useState('');
    const [holder, setHolder] = useState('');
    const [query, setQuery] = useState('');
    const [isAll, setIsAll] = useState(false);
    const scenes = useMemo(() => sceneChoices(story), [story]);
    const at = scenes.some(({ value }) => value === picked) ? picked : latestWrittenScene(story);
    const facts = useMemo(() => buildKnownFacts(story, { at, holder, query }), [story, at, holder, query]);
    const shown = isAll ? facts : facts.slice(0, FIRST);
    const isFiltered = Boolean(holder || query);
    const hasMany = useMemo(() => buildKnownFacts(story, { at }).length > FIRST, [story, at]);

    /** Nobody knows a new fact yet, so a filter would hide it. */
    const addFact = (): void => {
        setHolder('');
        setQuery('');
        editors.addFact(at);
    };

    return (
        <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3">
                <MenuField name="Scene" value={at} onChange={setPicked}>
                    {scenes.map(({ value, label }) => (
                        <option key={value} value={value}>
                            {label}
                        </option>
                    ))}
                </MenuField>
                <MenuField name="Who" value={holder} onChange={setHolder}>
                    <option value="">Everyone</option>
                    <option value={READER_ID}>The reader</option>
                    {castChoices(story).map(({ value, label }) => (
                        <option key={value} value={value}>
                            {label}
                        </option>
                    ))}
                </MenuField>
                {(hasMany || query) && (
                    <div className="relative col-span-2">
                        <Search
                            size={15}
                            aria-hidden="true"
                            className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-400 pointer-events-none"
                        />
                        <input
                            type="search"
                            aria-label="Search facts"
                            placeholder="Search"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            className="w-full min-h-11 bg-surface border border-edge-strong rounded-xl pl-10 pr-4 text-sm max-md:text-base text-ink-900 placeholder:text-ink-500 focus:border-gold outline-none"
                        />
                    </div>
                )}
            </div>
            {facts.length === 0 ? (
                <p className="text-sm text-ink-500">{isFiltered ? 'Nothing found' : 'No facts yet'}</p>
            ) : (
                <ul className="divide-y divide-edge">
                    {shown.map((known) => (
                        <Fact key={known.id} {...{ known, at, editors, isBusy, isInspectorMode }} />
                    ))}
                </ul>
            )}
            <div className="flex flex-wrap gap-3">
                {shown.length < facts.length && (
                    <button type="button" onClick={() => setIsAll(true)} className={QUIET_BUTTON}>
                        Show all {facts.length}
                    </button>
                )}
                <button type="button" disabled={isBusy} onClick={addFact} className={QUIET_BUTTON}>
                    Add a fact
                </button>
            </div>
        </div>
    );
}
