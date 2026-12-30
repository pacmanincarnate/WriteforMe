/**
 * @module views/editorial/PolishDetails
 * What else the last pass learned, each part folded: problems that ended without an edit, how
 * each scene reads, threads a reader may have lost, and the voice the edits are matched to.
 */

import { FoldedSection } from '@/components';
import { plainEditorialText, sceneNotes, type PolishLeft } from '@/domain/editorial';
import { polishSceneName, type EditorialHarness, type EditorialViewProps, type PolishScene } from './editorialTypes';
import { quietButton } from './PolishFindings';

export type PolishDetailsProps = Pick<
    EditorialViewProps,
    'isBusy' | 'editorialUseDeepLLM' | 'executeSingleHarnessTransaction'
> & {
    harness: EditorialHarness;
    scenes: PolishScene[];
    left: PolishLeft[];
};

/** Filled in by the built-in checks, which cannot say what a reader took from a scene. */
const NO_READER = /^Reader followed /;

function LeftAsItWas({ left, scenes, ...props }: PolishDetailsProps) {
    if (left.length === 0) return null;
    return (
        <FoldedSection title="Left as it was" summary={`${left.length} ${left.length === 1 ? 'passage' : 'passages'}`}>
            <ul className="divide-y divide-edge-soft">
                {left.map((item) => (
                    <li key={item.id} className="py-4 first:pt-1 last:pb-0 space-y-1.5 text-sm text-ink-700 break-words">
                        <p className="font-semibold text-ink-900">
                            {item.problem}{' '}
                            <span className="font-normal text-ink-600">
                                · {polishSceneName(scenes.find((scene) => scene.sceneId === item.sceneId))}
                            </span>
                        </p>
                        <p className="max-w-[46rem] font-serif text-[0.9375rem] leading-relaxed text-ink-900 line-clamp-3">{item.quote}</p>
                        <p className="max-w-[46rem]">{item.why}</p>
                        {item.canTry && props.editorialUseDeepLLM && (
                            <button
                                type="button"
                                className={quietButton}
                                disabled={props.isBusy}
                                onClick={() => void props.executeSingleHarnessTransaction(item.id)}
                            >
                                Try again
                            </button>
                        )}
                    </li>
                ))}
            </ul>
        </FoldedSection>
    );
}

function SceneBySceneNotes({ harness, scenes }: { harness: EditorialHarness; scenes: PolishScene[] }) {
    const rows = scenes
        .map((scene) => {
            const takeaway = harness.layer0Map?.[scene.sceneId]?.takeawaySummary || '';
            return {
                scene,
                notes: sceneNotes(harness.fullTelemetry?.sceneTelemetryMap?.[scene.sceneId]),
                takeaway: NO_READER.test(takeaway) ? '' : plainEditorialText(takeaway)
            };
        })
        .filter((row) => row.notes.length > 0 || row.takeaway);
    if (rows.length === 0) return null;
    return (
        <FoldedSection title="How each scene reads" summary={`${rows.length} ${rows.length === 1 ? 'scene' : 'scenes'}`}>
            <ul className="divide-y divide-edge-soft">
                {rows.map(({ scene, notes, takeaway }) => (
                    <li key={scene.sceneId} className="py-4 first:pt-1 last:pb-0 space-y-1.5 text-sm text-ink-700 break-words">
                        <p className="font-semibold text-ink-900">{polishSceneName(scene)}</p>
                        {takeaway && <p className="max-w-[46rem] leading-relaxed">{takeaway}</p>}
                        {notes.length > 0 && <p className="first-letter:uppercase">{notes.join(', ')}</p>}
                    </li>
                ))}
            </ul>
        </FoldedSection>
    );
}

function LostThreads({ harness, scenes }: { harness: EditorialHarness; scenes: PolishScene[] }) {
    const last = [...scenes].reverse().find((scene) => harness.layer0Map?.[scene.sceneId]);
    const lost = (last ? harness.layer0Map?.[last.sceneId]?.memoryTraces || [] : []).filter((trace) => trace.evaporated);
    if (lost.length === 0) return null;
    return (
        <FoldedSection title="Threads a reader may have lost" summary={lost.map((trace) => trace.label).join(', ')}>
            <ul className="divide-y divide-edge-soft">
                {lost.map((trace) => (
                    <li key={trace.id} className="py-3 first:pt-1 last:pb-0 text-sm break-words">
                        <p className="font-semibold text-ink-900">{trace.label}</p>
                        <p className="text-ink-700">Last touched {trace.wordsSinceLastReinforcement.toLocaleString()} words ago</p>
                    </li>
                ))}
            </ul>
        </FoldedSection>
    );
}

function Voice({ harness }: { harness: EditorialHarness }) {
    const voice = harness.voiceDna;
    const sentence = Math.round(Number(voice?.syntacticCadence?.meanWords) || 0);
    if (!voice || !sentence) return null;
    const dialogue = Math.round((voice.perceptualProfile?.dialogueRatio || 0) * 100);
    const passages = (voice.exemplars || []).map((passage) => passage.verbatimText || '').filter(Boolean);
    const facts = `Sentences of ${sentence} words on average, ${dialogue}% dialogue`;
    return (
        <FoldedSection title="The voice of the book" summary={facts}>
            <p className="text-sm text-ink-800">{facts}</p>
            {passages.map((passage, at) => (
                <blockquote key={at} className="max-w-[46rem] font-serif text-[0.9375rem] leading-relaxed text-ink-900 break-words border-l-2 border-edge-strong pl-4">
                    {passage}
                </blockquote>
            ))}
        </FoldedSection>
    );
}

export function PolishDetails(props: PolishDetailsProps) {
    const { harness, scenes } = props;
    return (
        <>
            <LeftAsItWas {...props} />
            <SceneBySceneNotes harness={harness} scenes={scenes} />
            <LostThreads harness={harness} scenes={scenes} />
            <Voice harness={harness} />
        </>
    );
}
