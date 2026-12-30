/**
 * @module views/editorial/PolishNeverChange
 * What the author wants left alone by every later pass: a phrase, a scene or a kind of problem.
 */

import { useState } from 'react';
import { FoldedSection, MenuField, Trash2 } from '@/components';
import { getNovelIgnoreRules, POLISH_PROBLEM_KINDS } from '@/domain/editorial';
import { polishSceneName, type EditorialViewProps, type PolishScene } from './editorialTypes';

type RuleType = 'ALLOW_PHRASE' | 'EXEMPT_SCENE' | 'IGNORE_DEFECT_CLASS';

export type PolishNeverChangeProps = Pick<
    EditorialViewProps,
    'story' | 'handleAddNovelIgnoreRule' | 'handleRemoveNovelIgnoreRule'
> & { scenes: PolishScene[] };

function ruleName(rule: Record<string, unknown>, scenes: PolishScene[]): string {
    const pattern = String(rule.pattern || rule.phrase || '');
    if (rule.rule_type === 'EXEMPT_SCENE') {
        const scene = scenes.find((item) => item.sceneId === pattern || item.displayCoord === pattern);
        return scene ? polishSceneName(scene) : pattern;
    }
    if (rule.rule_type === 'IGNORE_DEFECT_CLASS') return POLISH_PROBLEM_KINDS[pattern] || pattern;
    return pattern ? `“${pattern}”` : String(rule.reason || 'A rule from an older version');
}

export function PolishNeverChange({ story, scenes, ...props }: PolishNeverChangeProps) {
    const [type, setType] = useState<RuleType>('ALLOW_PHRASE');
    const [value, setValue] = useState('');
    const rules = getNovelIgnoreRules(story);
    const names = rules.map((rule) => ruleName(rule, scenes));

    const pick = (next: string): void => {
        setType(next as RuleType);
        setValue(next === 'EXEMPT_SCENE' ? scenes[0]?.sceneId || '' : next === 'IGNORE_DEFECT_CLASS' ? Object.keys(POLISH_PROBLEM_KINDS)[0] : '');
    };
    const add = (event: React.FormEvent): void => {
        event.preventDefault();
        if (!value.trim()) return;
        props.handleAddNovelIgnoreRule({ rule_type: type, pattern: value });
        if (type === 'ALLOW_PHRASE') setValue('');
    };

    return (
        <FoldedSection title="Never change" summary={names.join(', ') || 'Nothing yet'}>
            {names.length > 0 && (
                <ul className="divide-y divide-edge-soft">
                    {names.map((name, at) => (
                        <li key={`${at}-${name}`} className="flex items-center gap-1 text-sm text-ink-900">
                            <button
                                type="button"
                                aria-label={`Remove ${name}`}
                                title="Remove"
                                onClick={() => props.handleRemoveNovelIgnoreRule(at)}
                                className="shrink-0 w-11 h-11 flex items-center justify-center rounded-lg text-ink-500 hover:text-blush-700 cursor-pointer"
                            >
                                <Trash2 size={15} aria-hidden="true" />
                            </button>
                            <span className="min-w-0 break-words">{name}</span>
                        </li>
                    ))}
                </ul>
            )}
            <form onSubmit={add} className="grid grid-cols-1 md:grid-cols-[14rem_minmax(0,1fr)_auto] gap-3">
                <MenuField name="What to leave alone" value={type} onChange={pick}>
                    <option value="ALLOW_PHRASE">A phrase</option>
                    {scenes.length > 0 && <option value="EXEMPT_SCENE">A scene</option>}
                    <option value="IGNORE_DEFECT_CLASS">A kind of problem</option>
                </MenuField>
                {type === 'ALLOW_PHRASE' ? (
                    <input
                        type="text"
                        aria-label="Phrase"
                        value={value}
                        onChange={(e) => setValue(e.target.value)}
                        placeholder="The exact words"
                        className="w-full min-h-11 bg-inset border border-edge-strong rounded-xl px-4 text-sm max-md:text-base text-ink-900 outline-none focus:border-gold"
                    />
                ) : (
                    <MenuField name={type === 'EXEMPT_SCENE' ? 'Scene' : 'Kind of problem'} value={value} onChange={setValue}>
                        {type === 'EXEMPT_SCENE'
                            ? scenes.map((scene) => (
                                  <option key={scene.sceneId} value={scene.sceneId}>
                                      {polishSceneName(scene)}
                                  </option>
                              ))
                            : Object.entries(POLISH_PROBLEM_KINDS).map(([kind, label]) => (
                                  <option key={kind} value={kind}>
                                      {label}
                                  </option>
                              ))}
                    </MenuField>
                )}
                <button
                    type="submit"
                    disabled={!value.trim()}
                    className="min-h-11 px-6 rounded-xl border border-edge-strong bg-surface hover:bg-wash text-ink-800 text-sm font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    Add
                </button>
            </form>
        </FoldedSection>
    );
}
