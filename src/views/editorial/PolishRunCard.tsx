/**
 * @module views/editorial/PolishRunCard
 * What to polish and who reads it, with the two ways to start.
 */

import { MenuField } from '@/components';
import { VIEW_LABELS } from '@/config';
import { usesChargedModel } from '@/services/llm';
import { useSettingsStore } from '@/stores';
import { polishSceneName, type EditorialViewProps, type PolishScene } from './editorialTypes';

export type PolishRunCardProps = Pick<
    EditorialViewProps,
    | 'setView'
    | 'isBusy'
    | 'isRunningEditorialHarness'
    | 'editorialScopeSceneId'
    | 'setEditorialScopeSceneId'
    | 'editorialUseDeepLLM'
    | 'setEditorialUseDeepLLM'
    | 'runAutonomousEditorialHarness'
> & {
    scenes: PolishScene[];
    /** The last review found passages that wait for an edit, so that is the main thing to do. */
    hasWeakPassages: boolean;
};

const plainButton = 'border border-edge-strong bg-surface hover:bg-wash text-ink-800';
const mainButton = 'bg-btn hover:bg-btn-hover text-btn-ink';

export function PolishRunCard(props: PolishRunCardProps) {
    const { scenes, isBusy } = props;
    const isCharged = useSettingsStore(usesChargedModel);
    const scope = scenes.some((scene) => scene.sceneId === props.editorialScopeSceneId) ? props.editorialScopeSceneId : 'ALL';
    const run = (mode: string): void => {
        void props.runAutonomousEditorialHarness({ mode, scopeSceneId: scope, useLLM: props.editorialUseDeepLLM });
    };
    return (
        <section className="bg-surface p-5 sm:p-7 rounded-2xl border border-edge shadow-sm space-y-4">
            <h2 className="text-2xl sm:text-3xl font-bold font-serif text-ink-900 tracking-tight">{VIEW_LABELS.editorial}</h2>
            {scenes.length === 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-ink-700">No scene is written yet.</p>
                    <button
                        type="button"
                        onClick={() => props.setView('writer')}
                        className="min-h-11 px-6 rounded-xl bg-btn hover:bg-btn-hover text-btn-ink text-sm font-bold cursor-pointer max-md:flex-1"
                    >
                        Go to {VIEW_LABELS.writer}
                    </button>
                </div>
            ) : (
                <>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <MenuField name="What to polish" value={scope} onChange={props.setEditorialScopeSceneId}>
                            <option value="ALL">
                                {scenes.length === 1 ? 'The one written scene' : `All ${scenes.length} written scenes`}
                            </option>
                            {scenes.map((scene) => (
                                <option key={scene.sceneId} value={scene.sceneId}>
                                    {polishSceneName(scene)}
                                </option>
                            ))}
                        </MenuField>
                        <MenuField
                            name="Who reads and edits"
                            value={props.editorialUseDeepLLM ? 'model' : 'checks'}
                            onChange={(value) => props.setEditorialUseDeepLLM(value === 'model')}
                        >
                            <option value="model">The AI model{isCharged && ', paid'}</option>
                            <option value="checks">The built-in checks, free</option>
                        </MenuField>
                    </div>
                    <div className="flex flex-wrap justify-end gap-3">
                        <button
                            type="button"
                            onClick={() => run('review_only')}
                            disabled={isBusy}
                            className={`${plainButton} min-h-11 px-4 md:px-5 whitespace-nowrap rounded-xl text-sm font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed max-md:flex-1`}
                        >
                            Review only
                        </button>
                        <button
                            type="button"
                            onClick={() => run('full_pipeline')}
                            disabled={isBusy}
                            className={`${props.hasWeakPassages ? plainButton : mainButton} min-h-11 px-4 md:px-6 whitespace-nowrap rounded-xl text-sm font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed max-md:flex-1`}
                        >
                            {props.isRunningEditorialHarness ? 'Working…' : 'Review and edit'}
                        </button>
                    </div>
                </>
            )}
        </section>
    );
}
