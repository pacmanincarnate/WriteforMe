/**
 * @module views/dashboard/SecretsAndBeliefs
 * The Overview's card on what is hidden and who knows what. What it says comes from
 * `beliefReport` and `secretReport`; the forms are in `useFactEditors`.
 */

import { useMemo, useState } from 'react';
import { ChoiceBar, FoldedSection } from '@/components';
import { beliefChanges, buildSecretReports, type ContinuityStoryState } from '@/domain/continuity';
import { useFactEditors, type UseFactEditorsParams } from '@/hooks/useFactEditors';
import { SecretList } from './SecretList';
import { WhoKnowsWhat } from './WhoKnowsWhat';
import type { DashboardStory, DashboardViewProps } from './dashboardTypes';

type SecretsAndBeliefsProps = Pick<
    DashboardViewProps,
    'story' | 'setStory' | 'isInspectorMode' | 'openFormModal' | 'requestConfirm' | 'retroactivelyInjectClue' | 'loading'
>;

type Tab = 'secrets' | 'facts' | 'changes';

export function SecretsAndBeliefs({
    story,
    setStory,
    isInspectorMode,
    openFormModal,
    requestConfirm,
    retroactivelyInjectClue,
    loading
}: SecretsAndBeliefsProps) {
    const told = story as unknown as ContinuityStoryState;
    const secrets = useMemo(() => buildSecretReports(told), [told]);
    const changes = useMemo(() => beliefChanges(told), [told]);
    const [tab, setTab] = useState<Tab>(secrets.length > 0 ? 'secrets' : 'facts');

    const changeStory: UseFactEditorsParams['changeStory'] = (change) =>
        setStory((prev) => change(prev as unknown as ContinuityStoryState) as unknown as DashboardStory);
    const editors = useFactEditors({ story: told, changeStory, openForm: openFormModal, requestConfirm, isInspectorMode });

    const tabs: Array<{ value: Tab; label: string }> = [
        { value: 'secrets', label: 'Secrets' },
        { value: 'facts', label: 'Who knows what' }
    ];
    if (changes.length > 0) tabs.push({ value: 'changes', label: 'What changed' });

    return (
        <FoldedSection
            title="Secrets and beliefs"
            summary={secrets.length > 0 ? `${secrets.length} ${secrets.length === 1 ? 'secret' : 'secrets'}` : undefined}
        >
            <ChoiceBar name="Secrets and beliefs" size="sm" value={tab} options={tabs} onChange={setTab} />
            {tab === 'secrets' && (
                <SecretList
                    secrets={secrets}
                    isBusy={loading}
                    onEdit={editors.editSecret}
                    onWriteIn={(secret, clue) => void retroactivelyInjectClue(secret.id, clue.index, story)}
                />
            )}
            {tab === 'facts' && (
                <WhoKnowsWhat story={told} editors={editors} isBusy={loading} isInspectorMode={isInspectorMode} />
            )}
            {tab === 'changes' && (
                <ol className="divide-y divide-edge">
                    {changes.map((change, at) => (
                        <li key={at} className="py-3 text-sm text-ink-800 leading-relaxed">
                            {change.scene && <span className="block text-xs text-ink-500">Scene {change.scene}</span>}
                            {change.text}
                            {change.quote && <span className="block font-serif">“{change.quote}”</span>}
                        </li>
                    ))}
                </ol>
            )}
        </FoldedSection>
    );
}
