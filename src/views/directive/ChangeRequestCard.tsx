/**
 * @module views/directive/ChangeRequestCard
 * What the author asks for. While there is a plan it stands above it as text, so the plan is
 * read against the request. Discarding the plan brings the field back with the same words.
 */

import { MenuField } from '@/components';
import { VIEW_LABELS } from '@/config';
import type { DirectiveStoryStats } from '@/domain/story';

/** What a change may do to scenes that are written. */
type WrittenScenes = 'both' | 'outline' | 'text';

export interface ChangeRequestCardProps {
    request: string;
    onRequest: (text: string) => void;
    stats: DirectiveStoryStats;
    hasPlan: boolean;
    isBusy: boolean;
    isPlanning: boolean;
    protectWrittenProse: boolean;
    setProtectWrittenProse: (protect: boolean) => void;
    cascadeSceneChanges: boolean;
    setCascadeSceneChanges: (cascade: boolean) => void;
    onPlan: () => void;
    /** The plan that was on the page before, when there is one. */
    onLastPlan?: () => void;
}

function suggestions(stats: DirectiveStoryStats): Array<{ label: string; request: string }> {
    const list: Array<{ label: string; request: string }> = [];
    if (stats.firstDevelopedSeq) {
        const { number } = stats.firstDevelopedSeq;
        list.push({ label: `Add a scene to Sequence ${number}`, request: `Add a high-stakes confrontation scene to Sequence ${number}.` });
    }
    if (stats.firstUnwrittenSeq) {
        const { number, title } = stats.firstUnwrittenSeq;
        list.push({
            label: `Steer Sequence ${number}`,
            request: `In Sequence ${number} (${title}), have more investigation and quiet moments between the characters.`
        });
    }
    if (stats.firstCastName) {
        list.push({
            label: `Deepen ${stats.firstCastName}`,
            request: `Deepen ${stats.firstCastName}'s core flaw and bring their arc and scenes in line with it.`
        });
    }
    if (stats.latestWrittenRef) {
        const { label } = stats.latestWrittenRef;
        list.push({ label: `Polish ${label}`, request: `Sharpen the dialogue in ${label} without changing what happens.` });
    }
    return list;
}

export function ChangeRequestCard(props: ChangeRequestCardProps) {
    const { request, hasPlan, isBusy } = props;
    const written: WrittenScenes = props.protectWrittenProse ? 'text' : props.cascadeSceneChanges ? 'both' : 'outline';
    return (
        <section className="bg-surface p-5 sm:p-7 rounded-2xl border border-edge shadow-sm space-y-4">
            <h2 className="text-2xl sm:text-3xl font-bold font-serif text-ink-900 tracking-tight">{VIEW_LABELS.directive}</h2>
            {hasPlan ? (
                <p className="break-words whitespace-pre-wrap text-ink-900 leading-relaxed">{request}</p>
            ) : (
                <>
                    <textarea
                        aria-label="What should change"
                        value={request}
                        rows={4}
                        onChange={(e) => props.onRequest(e.target.value)}
                        placeholder="What should change?"
                        className="w-full bg-inset text-ink-900 border border-edge-strong rounded-xl px-4 py-3 text-base md:text-sm outline-none focus:border-gold placeholder:text-ink-500 resize-y leading-relaxed"
                        disabled={isBusy}
                    />
                    {!request.trim() && (
                        <div className="flex flex-wrap gap-2">
                            {suggestions(props.stats).map((idea) => (
                                <button
                                    key={idea.label}
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => props.onRequest(idea.request)}
                                    className="min-h-11 md:min-h-8 px-3 rounded-lg border border-edge-strong bg-surface hover:bg-wash text-ink-800 text-xs font-medium cursor-pointer disabled:opacity-50"
                                >
                                    {idea.label}
                                </button>
                            ))}
                        </div>
                    )}
                    {props.stats.writtenSceneCount > 0 && (
                        <label className="flex flex-col md:flex-row md:items-center gap-1 md:gap-3 text-sm text-ink-800">
                            Written scenes
                            <MenuField
                                name="Written scenes"
                                value={written}
                                onChange={(value) => {
                                    props.setProtectWrittenProse(value === 'text');
                                    props.setCascadeSceneChanges(value !== 'outline');
                                }}
                            >
                                <option value="both">Change outline and text</option>
                                <option value="outline">Change the outline only</option>
                                <option value="text">Change the text only</option>
                            </MenuField>
                        </label>
                    )}
                    <div className="flex flex-wrap justify-end gap-3">
                        {props.onLastPlan && (
                            <button
                                type="button"
                                disabled={isBusy}
                                onClick={props.onLastPlan}
                                className="min-h-11 px-4 rounded-xl text-sm font-bold text-ink-700 hover:bg-wash cursor-pointer disabled:opacity-50"
                            >
                                Back to the last plan
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={props.onPlan}
                            disabled={isBusy || !request.trim()}
                            className="min-h-11 px-6 rounded-xl bg-btn hover:bg-btn-hover text-btn-ink text-sm font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed max-md:flex-1"
                        >
                            {props.isPlanning ? 'Planning…' : 'Plan the change'}
                        </button>
                    </div>
                </>
            )}
        </section>
    );
}
