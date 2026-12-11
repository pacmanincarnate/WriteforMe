/**
 * @module views/settings/SettingsPipelineReviewAgents
 * Pipeline review agents: off / flag / auto-fix choice bar.
 */

import { ChoiceBar } from '@/components';
import { VIEW_LABELS } from '@/config';
import { CHECK_MODE_CHOICES, reviewMode, reviewSwitches, type CheckMode } from '@/domain/checks/checkMode';
import { useFeatureOptionsStore } from '@/stores';
import type { SettingsPipelineTabProps } from './settingsTypes';

const REVIEW_TITLE = 'Pipeline Review Agents';
const REVIEW_HELP: Record<Exclude<CheckMode, 'off'>, string> = {
    flag: `Reviewers read each step and their notes go to the ${VIEW_LABELS.logs}. Drafts are accepted as written, slop included.`,
    fix: 'Reviewers read each step and their notes are applied automatically. Adds calls per step.'
};

type SettingsPipelineReviewAgentsProps = Pick<
    SettingsPipelineTabProps,
    | 'enableReview'
    | 'setEnableReview'
>;

export function SettingsPipelineReviewAgents({
    enableReview,
    setEnableReview,
}: SettingsPipelineReviewAgentsProps) {
    const reviewFlagOnly = useFeatureOptionsStore((st) => st.options.reviewFlagOnly);
    const setFeatureOption = useFeatureOptionsStore((st) => st.setOption);
    const reviewAgentsMode = reviewMode(enableReview, reviewFlagOnly);

    return (
            <div className="p-4 bg-inset border border-edge-strong rounded-xl space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                    <span className="text-xs font-bold text-ink-900 uppercase tracking-wider font-mono">
                        {REVIEW_TITLE}
                    </span>
                    <ChoiceBar
                        name={REVIEW_TITLE}
                        value={reviewAgentsMode}
                        options={CHECK_MODE_CHOICES}
                        onChange={(mode) => {
                            const next = reviewSwitches(mode);
                            setEnableReview(next.enableReview);
                            setFeatureOption('reviewFlagOnly', next.reviewFlagOnly);
                        }}
                    />
                </div>
                {reviewAgentsMode !== 'off' && <p className="text-xs text-ink-500">{REVIEW_HELP[reviewAgentsMode]}</p>}
            </div>
    );
}
