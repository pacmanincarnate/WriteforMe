/**
 * @module views/settings/SettingsPromptsTab
 * The prompts, in the order a story is made (`src/prompts/promptCatalog.ts`), folded until they
 * are opened or searched. See docs/EDITABLE_PROMPTS.md.
 */

import { useMemo, useState } from 'react';
import { FoldRow, SearchField, SettingGroup } from '@/components';
import { usePromptOverrides } from '@/hooks';
import type { EditablePromptView } from '@/prompts/overrides';
import { downloadBlob } from '@/services/browser';
import { useUiStore } from '@/stores';
import { problemInWords } from '@/utils';
import { PromptEditor } from './PromptEditor';
import { SettingsFileButtons } from './SettingsFileButtons';

/** What sets a prompt apart from one nobody touched, the most pressing first. */
const STATES = ['Not in use', 'Not saved', 'New default', 'Edited'] as const;
type PromptState = (typeof STATES)[number];

const STATE_COLOURS: Record<PromptState, string> = {
    'Not in use': 'text-blush-700',
    'Not saved': 'text-gold-ink',
    'New default': 'text-gold-ink',
    Edited: 'text-ink-500'
};

function stateOf(prompt: EditablePromptView, drafts: Record<string, string>): PromptState | undefined {
    if (drafts[prompt.key] !== undefined) return 'Not saved';
    if (prompt.problem) return 'Not in use';
    if (prompt.outdated) return 'New default';
    return prompt.customized ? 'Edited' : undefined;
}

/** A name and its state, with a real space between them for screen readers. */
function Named({ name, state }: { name: string; state?: PromptState }) {
    return (
        <>
            {name}
            {state && ' '}
            {state && <span className={`ml-1 text-xs font-semibold ${STATE_COLOURS[state]}`}>{state}</span>}
        </>
    );
}

const counted = (count: number): string => `${count} ${count === 1 ? 'prompt' : 'prompts'}`;

export function SettingsPromptsTab() {
    const { prompts, savePrompt, resetPrompt, exportPrompts, readImport } = usePromptOverrides();
    const drafts = useUiStore((s) => s.promptDrafts);
    const setPromptDraft = useUiStore((s) => s.setPromptDraft);
    const showToast = useUiStore((s) => s.showToast);
    const requestConfirm = useUiStore((s) => s.requestConfirm);
    const [search, setSearch] = useState('');
    const query = search.trim().toLowerCase();

    const groups = useMemo(() => {
        const byTitle = new Map<string, EditablePromptView[]>();
        prompts
            .filter(({ label, description, group, key }) =>
                `${label} ${description} ${group} ${key}`.toLowerCase().includes(query)
            )
            .forEach((prompt) => byTitle.set(prompt.group, [...(byTitle.get(prompt.group) ?? []), prompt]));
        return [...byTitle];
    }, [prompts, query]);

    const exportFile = () => {
        const file = exportPrompts();
        downloadBlob(
            new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }),
            `ellipsisprose-prompts-${file.exportedAt.slice(0, 10)}.json`
        );
    };

    const importFile = async (file: File) => {
        let found: ReturnType<typeof readImport>;
        try {
            found = readImport(await file.text());
        } catch (err) {
            showToast(`The file could not be read: ${problemInWords(err)}`, 'error');
            return;
        }
        if ('error' in found) {
            showToast(found.error, 'error');
            return;
        }
        const { report, accept } = found;
        const typedOver = report.imported.filter(({ key }) => drafts[key] !== undefined);
        const lost = [...new Set([...report.replaced, ...typedOver.map(({ label }) => label)])];
        const take = () => {
            const refused = accept();
            if (refused) {
                showToast(refused, 'error');
                return;
            }
            report.imported.forEach(({ key }) => setPromptDraft(key, null));
            const [unusable, unknown] = [report.notInUse.length, report.unknown.length];
            const result = [
                `${counted(report.imported.length)} imported`,
                unusable > 0 && `${unusable} not in use`,
                unknown > 0 && `${unknown} left out that this version does not have`
            ];
            showToast(result.filter(Boolean).join(', '), unusable > 0 ? 'warning' : 'success');
        };
        if (lost.length === 0) return take();
        const isOne = lost.length === 1;
        void requestConfirm({
            title: isOne ? `Replace your “${lost[0]}”?` : `Replace ${counted(lost.length)} of yours?`,
            message: isOne
                ? 'Your text is lost. The one in the file takes its place.'
                : `Your texts are lost, and those in the file take their place: ${lost.join(', ')}.`,
            confirmLabel: 'Replace',
            danger: true,
            onConfirm: take
        });
    };

    return (
        <SettingGroup>
            <div>
                <div className="pt-4 pb-2">
                    <SearchField name="Find a prompt" value={search} onChange={setSearch} />
                </div>
                <div className="divide-y divide-edge">
                    {groups.map(([title, found]) => {
                        const states = found.map((prompt) => stateOf(prompt, drafts));
                        return (
                            <FoldRow
                                key={`${title}-${query ? 'found' : 'all'}`}
                                startsOpen={Boolean(query)}
                                heading={
                                    <Named
                                        name={title}
                                        state={STATES.find((state) => states.includes(state))}
                                    />
                                }
                            >
                                <div className="pb-2 pl-3 sm:pl-5 divide-y divide-edge">
                                    {found.map((prompt, at) => (
                                        <FoldRow
                                            key={prompt.key}
                                            heading={
                                                <span className="block text-[0.8125rem]">
                                                    <Named name={prompt.label} state={states[at]} />
                                                    <span className="block font-normal text-ink-500">
                                                        {prompt.description}
                                                    </span>
                                                </span>
                                            }
                                        >
                                            <PromptEditor
                                                prompt={prompt}
                                                onSave={savePrompt}
                                                onReset={resetPrompt}
                                            />
                                        </FoldRow>
                                    ))}
                                </div>
                            </FoldRow>
                        );
                    })}
                </div>
                {groups.length === 0 && (
                    <p role="status" className="py-4 text-[0.8125rem] text-ink-500">
                        No prompt has “{search.trim()}”
                    </p>
                )}
            </div>
            <div className="py-3 flex flex-wrap items-center justify-end gap-2">
                <SettingsFileButtons
                    onImport={(file) => void importFile(file)}
                    onExport={exportFile}
                    hasNothingToExport={!prompts.some((prompt) => prompt.customized)}
                    testId="prompts-import-input"
                />
            </div>
        </SettingGroup>
    );
}
