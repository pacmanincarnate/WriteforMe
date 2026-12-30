/**
 * @module views/dashboard/PinnedFacts
 * Facts the writer (or a scene) pinned: promises, deadlines and dangers the story must not forget.
 * What people, places and things are like right now is on the World page.
 */

import { EditButton, FoldedSection, Plus, X } from '@/components';
import { WORLD_SINGLETON_ID } from '@/config/entityRegistry';
import { cloneUnifiedMemory, commitPinnedFlag, resolvePinnedFlag, storyMemoryOf } from '@/domain/memory';
import type { PinnedFlagRecord, UnifiedStoryMemory } from '@/types';
import type { DashboardViewProps } from './dashboardTypes';

type PinnedFactsProps = Pick<
    DashboardViewProps,
    'story' | 'setStory' | 'openEditModal' | 'openFormModal' | 'requestConfirm'
>;

const KINDS: Record<string, string> = {
    obligation: 'Obligation',
    deadline: 'Deadline',
    hazard: 'Danger',
    promise: 'Promise'
};

const TOUCH = 'shrink-0 max-md:w-11 max-md:h-11 max-md:-my-3';

/** Whose fact it is, its kind, where it came from and when it is due; what is ordinary is left out. */
function aboutFact(fact: PinnedFlagRecord, memory: UnifiedStoryMemory): string {
    const subject = memory.entities[fact.entity_id];
    return [
        subject?.primitive !== 'world' && subject?.canonical_name,
        KINDS[fact.flag_kind || ''],
        fact.created_coord && fact.created_coord !== '0.0' && `Scene ${fact.created_coord}`,
        typeof fact.due_day === 'number' && `Due day ${fact.due_day}`
    ]
        .filter(Boolean)
        .join(' · ');
}

export function PinnedFacts({ story, setStory, openEditModal, openFormModal, requestConfirm }: PinnedFactsProps) {
    const memory = storyMemoryOf(story);
    const facts = memory.pinned_flags.filter((fact) => fact.resolved_at_coord === null);
    const today = memory.world_clock?.story_day ?? 0;
    const lateOnes = facts.filter((fact) => typeof fact.due_day === 'number' && fact.due_day < today).length;

    const change = (edit: (memory: UnifiedStoryMemory) => void) =>
        setStory((prev) => {
            const next = cloneUnifiedMemory(storyMemoryOf(prev));
            edit(next);
            return { ...prev, memory: next };
        });
    const now = (at: UnifiedStoryMemory) => at.world_clock?.last_coord || '0.0';

    const add = () =>
        openFormModal({
            title: 'Pin a fact',
            submitLabel: 'Pin',
            fields: [
                {
                    key: 'statement',
                    label: 'What the story must not forget',
                    placeholder: 'The brass key is sealed inside the north chimney.',
                    type: 'textarea',
                    rows: 3,
                    required: true
                }
            ],
            onSubmit: (data) => {
                const statement = String(data.statement || '').trim();
                if (statement) change((at) => commitPinnedFlag(at, { entity_id: WORLD_SINGLETON_ID, statement }, now(at)));
            }
        });
    const unpin = (fact: PinnedFlagRecord) =>
        requestConfirm({
            title: 'Unpin this fact?',
            message: `New scenes are no longer reminded of it: “${fact.statement}”`,
            confirmLabel: 'Unpin',
            danger: true,
            onConfirm: () => change((at) => resolvePinnedFlag(at, fact.id, now(at)))
        });

    const summary = [
        facts.length ? facts.map((fact) => fact.statement).join(' · ') : 'None yet',
        lateOnes && `${lateOnes} overdue`
    ];
    return (
        <FoldedSection title="Pinned facts" summary={summary.filter(Boolean).reverse().join(' · ')}>
            {facts.length > 0 && (
                <ul className="divide-y divide-edge">
                    {facts.map((fact) => {
                        const isLate = typeof fact.due_day === 'number' && fact.due_day < today;
                        const about = aboutFact(fact, memory);
                        return (
                            <li key={fact.id} className="py-4 first:pt-0 last:pb-0">
                                <div className="flex items-start gap-1">
                                    <p className="min-w-0 flex-1 text-sm text-ink-900 font-serif leading-relaxed whitespace-pre-wrap break-words">
                                        {fact.statement}
                                    </p>
                                    <EditButton
                                        title="pinned fact"
                                        about={fact.statement}
                                        onSave={() =>
                                            openEditModal('Pinned fact', fact.statement, (text) => {
                                                const statement = text.trim();
                                                if (!statement) return;
                                                change((at) => {
                                                    const target = at.pinned_flags.find((flag) => flag.id === fact.id);
                                                    if (target) target.statement = statement;
                                                });
                                            })
                                        }
                                        className={TOUCH}
                                    />
                                    <button
                                        type="button"
                                        title="Unpin"
                                        aria-label={`Unpin: ${fact.statement}`}
                                        onClick={() => unpin(fact)}
                                        className={`w-5 h-5 flex items-center justify-center rounded text-ink-400 hover:text-blush-700 hover:bg-blush-tint transition-colors ${TOUCH} max-md:-mr-3`}
                                    >
                                        <X size={12} />
                                    </button>
                                </div>
                                {about && (
                                    <p className="text-xs text-ink-500">
                                        {about}
                                        {isLate && ', '}
                                        {isLate && <span className="font-semibold text-blush-700">now day {today}</span>}
                                    </p>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
            <button
                type="button"
                onClick={add}
                className="min-h-11 md:min-h-0 px-3.5 py-2 rounded-xl border border-edge-strong bg-surface hover:bg-wash text-xs font-bold text-ink-800 flex items-center gap-1.5 transition-colors"
            >
                <Plus size={14} /> Pin a fact
            </button>
        </FoldedSection>
    );
}
