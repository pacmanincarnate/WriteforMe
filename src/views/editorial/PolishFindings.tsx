/**
 * @module views/editorial/PolishFindings
 * What the last pass found, one row per scene. A scene opens to its problems, each with the text
 * as it was and as it is, and a way to undo the edit, make it or try another.
 */

import { FoldedSection, Redline } from '@/components';
import { polishOutcome, type PolishFinding, type PolishLeft } from '@/domain/editorial';
import { polishSceneName, type EditorialViewProps, type PolishScene } from './editorialTypes';

export const quietButton =
    'min-h-11 md:min-h-9 px-4 rounded-lg border border-edge-strong bg-surface hover:bg-wash text-xs font-bold text-ink-800 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

export type PolishFindingsProps = Pick<
    EditorialViewProps,
    | 'isBusy'
    | 'openScene'
    | 'editorialUseDeepLLM'
    | 'runAutonomousEditorialHarness'
    | 'revertAllHarnessTransactions'
    | 'executeSingleHarnessTransaction'
    | 'revertHarnessTransaction'
> & {
    findings: PolishFinding[];
    left: PolishLeft[];
    scenes: PolishScene[];
    lastRunAt?: string | number;
};

const MAIN_LABELS: Record<PolishFinding['state'], string> = {
    suggested: 'Edit this passage',
    undone: 'Edit it again',
    edited: 'Undo'
};

function Finding({ finding, ...props }: PolishFindingsProps & { finding: PolishFinding }) {
    const isEdited = finding.state === 'edited';
    const edit = (): void => void props.executeSingleHarnessTransaction(finding.id);
    const undo = (): void => void props.revertHarnessTransaction(finding.id);
    return (
        <li className="py-5 first:pt-1 last:pb-0 space-y-3">
            <p className="font-semibold text-[0.9375rem] text-ink-900 break-words">{finding.problem}</p>
            <div className="max-w-[46rem] font-serif text-[0.9375rem] leading-relaxed text-ink-900 break-words space-y-2">
                {finding.after ? (
                    <Redline before={finding.before} after={finding.after} />
                ) : (
                    <p className="whitespace-pre-line">{finding.before}</p>
                )}
            </div>
            {finding.reasons.length > 0 && (
                <details className="text-sm text-ink-700">
                    <summary className="w-fit min-h-11 md:min-h-0 flex items-center cursor-pointer font-medium underline underline-offset-4 decoration-edge-strong">
                        Why
                    </summary>
                    <dl className="max-w-[46rem] mt-2 space-y-2 leading-relaxed">
                        {finding.reasons.map((reason, at) => (
                            <div key={at} className="grid grid-cols-1 sm:grid-cols-[5rem_minmax(0,1fr)] gap-x-4">
                                <dt className="text-xs text-ink-600 sm:pt-0.5">{reason.label}</dt>
                                <dd className="min-w-0 break-words">{reason.text}</dd>
                            </div>
                        ))}
                    </dl>
                </details>
            )}
            <div className="flex flex-wrap items-center gap-2">
                {/* One button that turns from edit to undo, so the keyboard stays on it. */}
                <button type="button" className={quietButton} disabled={props.isBusy} onClick={isEdited ? undo : edit}>
                    {MAIN_LABELS[finding.state]}
                </button>
                {/* The built-in checks would only make the same edit again. */}
                {isEdited && props.editorialUseDeepLLM && (
                    <button type="button" className={quietButton} disabled={props.isBusy} onClick={edit}>
                        Try another edit
                    </button>
                )}
            </div>
        </li>
    );
}

export function PolishFindings(props: PolishFindingsProps) {
    const { findings, scenes, isBusy } = props;
    const suggested = findings.filter((finding) => finding.state === 'suggested').length;
    const sceneIds = [...new Set(findings.map((finding) => finding.sceneId))];
    const ranAt = props.lastRunAt
        ? new Date(props.lastRunAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
        : '';
    return (
        <section className="space-y-3" aria-label="What the last pass found">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-1">
                {findings.some((finding) => finding.state === 'edited') && (
                    <button
                        type="button"
                        className={quietButton}
                        disabled={isBusy}
                        onClick={() => void props.revertAllHarnessTransactions()}
                    >
                        Undo all edits
                    </button>
                )}
                <p role="status" className="md:flex-1 max-md:order-first max-md:basis-full text-[0.9375rem] font-semibold text-ink-900">
                    {polishOutcome(findings, props.left)}
                    {ranAt && <span className="font-normal text-ink-600"> · {ranAt}</span>}
                </p>
                {suggested > 1 && (
                    <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                            void props.runAutonomousEditorialHarness({
                                mode: 'execute_plan',
                                scopeSceneId: 'ALL',
                                useLLM: props.editorialUseDeepLLM
                            })
                        }
                        className="min-h-11 px-6 whitespace-nowrap rounded-xl bg-btn hover:bg-btn-hover text-btn-ink text-sm font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed max-md:flex-1"
                    >
                        Edit all {suggested}
                    </button>
                )}
            </div>
            {sceneIds.map((sceneId) => {
                const scene = scenes.find((item) => item.sceneId === sceneId);
                const here = findings.filter((finding) => finding.sceneId === sceneId);
                return (
                    <FoldedSection
                        key={sceneId}
                        title={polishSceneName(scene)}
                        summary={polishOutcome(here)}
                        defaultOpen={sceneIds.length === 1}
                    >
                        {scene && (
                            <button type="button" className={quietButton} onClick={() => props.openScene(scene.seqIdx, scene.sceneIdx)}>
                                Open the scene
                            </button>
                        )}
                        <ul className="divide-y divide-edge-soft">
                            {here.map((finding) => (
                                <Finding key={finding.id} finding={finding} {...props} />
                            ))}
                        </ul>
                    </FoldedSection>
                );
            })}
        </section>
    );
}
