/**
 * @module views/directive/DirectiveFieldsStoryState.tsx
 * Field editors for persistent story-state actions: mandates, secrets, lore, continuity facts & metadata.
 */

import { renderEntityPicker } from './DirectiveEntityPicker';
import type { DirectiveFieldEditorProps } from './directiveTypes';

export function DirectiveFieldsStoryState({
    act,
    actIdx,
    story,
    isExecutingDirective,
    onUpdateDetail,
}: DirectiveFieldEditorProps) {
    return (
        <>
                            {act.action_type === 'PERSIST_FUTURE_MANDATE' && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <label className="space-y-1 block text-xs text-iris-800 font-bold uppercase font-mono">
                                        Container Scope
                                        <select
                                            value={String(act.details.target_scope || 'auto')}
                                            onChange={(e) =>
                                                onUpdateDetail(
                                                    actIdx,
                                                    'target_scope',
                                                    e.target.value
                                                )
                                            }
                                            className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-mono normal-case"
                                            disabled={isExecutingDirective}
                                        >
                                            <option value="auto">
                                                Auto (Closest generated container)
                                            </option>
                                            <option value="sequence">Sequence Description</option>
                                            <option value="act">Act Mandate</option>
                                            <option value="story_author_note">
                                                Story Author&apos;s Note (Global)
                                            </option>
                                        </select>
                                    </label>
                                    <label className="space-y-1 block text-xs text-iris-800 font-bold uppercase font-mono">
                                        Mandate Label (Optional)
                                        <input
                                            type="text"
                                            value={String(act.details.mandate_label || '')}
                                            onChange={(e) =>
                                                onUpdateDetail(
                                                    actIdx,
                                                    'mandate_label',
                                                    e.target.value
                                                )
                                            }
                                            placeholder="e.g. Pacing, Investigation, Bonding"
                                            className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-normal normal-case"
                                            disabled={isExecutingDirective}
                                        />
                                    </label>
                                    <label className="space-y-1 block md:col-span-2 text-xs text-iris-800 font-bold uppercase font-mono">
                                        Persisted Future Mandate
                                        <textarea
                                            value={String(act.details.mandate_text ?? '')}
                                            onChange={(e) =>
                                                onUpdateDetail(
                                                    actIdx,
                                                    'mandate_text',
                                                    e.target.value
                                                )
                                            }
                                            className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full h-24 resize-none font-normal normal-case leading-relaxed"
                                            disabled={isExecutingDirective}
                                        />
                                    </label>
                                </div>
                            )}

                            {['ADD_SECRET', 'MODIFY_SECRET'].includes(act.action_type) && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    {act.action_type === 'MODIFY_SECRET' &&
                                        (story.secret_vault || []).length > 0 && (
                                            <label className="space-y-1 block md:col-span-2 text-xs text-purple-800 font-bold uppercase font-mono">
                                                Target Secret from Vault
                                                <select
                                                    value={String(act.details.secret_id || '')}
                                                    onChange={(e) => {
                                                        const sec = (story.secret_vault || []).find(
                                                            (s) => s.id === e.target.value
                                                        );
                                                        onUpdateDetail(
                                                            actIdx,
                                                            'secret_id',
                                                            e.target.value
                                                        );
                                                        if (sec && !act.details.title) {
                                                            onUpdateDetail(
                                                                actIdx,
                                                                'title',
                                                                sec.title
                                                            );
                                                        }
                                                    }}
                                                    className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-normal normal-case"
                                                    disabled={isExecutingDirective}
                                                >
                                                    <option value="">
                                                        -- Match by Secret Title below --
                                                    </option>
                                                    {(story.secret_vault || []).map((sec) => (
                                                        <option key={sec.id} value={sec.id}>
                                                            {sec.title} ({sec.id})
                                                        </option>
                                                    ))}
                                                </select>
                                            </label>
                                        )}
                                    <label className="space-y-1 block text-xs text-purple-800 font-bold uppercase font-mono">
                                        Secret Title
                                        <input
                                            type="text"
                                            value={String(act.details.title ?? '')}
                                            onChange={(e) =>
                                                onUpdateDetail(actIdx, 'title', e.target.value)
                                            }
                                            className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-normal normal-case"
                                            disabled={isExecutingDirective}
                                        />
                                    </label>
                                    <label className="space-y-1 block text-xs text-purple-800 font-bold uppercase font-mono">
                                        Category
                                        <select
                                            value={String(act.details.category || 'plot_mystery')}
                                            onChange={(e) =>
                                                onUpdateDetail(actIdx, 'category', e.target.value)
                                            }
                                            className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-mono normal-case"
                                            disabled={isExecutingDirective}
                                        >
                                            <option value="plot_mystery">Plot Mystery</option>
                                            <option value="dramatic_irony">Dramatic Irony</option>
                                            <option value="character_concealment">
                                                Character Concealment
                                            </option>
                                            <option value="red_herring">Red Herring</option>
                                        </select>
                                    </label>
                                    {(
                                        [
                                            ['known_by', 'Known By (Comma separated)'],
                                            ['concealed_from', 'Concealed From (Comma separated)'],
                                            ['reveal_target_act', 'Reveal Target Act'],
                                            ['reveal_target_sequence', 'Reveal Target Sequence']
                                        ] as const
                                    ).map(([field, label]) => (
                                        <label
                                            key={field}
                                            className="space-y-1 block text-xs text-purple-800 font-bold uppercase font-mono"
                                        >
                                            {label}
                                            <input
                                                type="text"
                                                value={String(act.details[field] ?? '')}
                                                onChange={(e) =>
                                                    onUpdateDetail(actIdx, field, e.target.value)
                                                }
                                                className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-normal normal-case"
                                                disabled={isExecutingDirective}
                                            />
                                        </label>
                                    ))}
                                    <label className="space-y-1 block md:col-span-2 text-xs text-purple-800 font-bold uppercase font-mono">
                                        Hidden Truth
                                        <textarea
                                            value={String(act.details.truth ?? '')}
                                            onChange={(e) =>
                                                onUpdateDetail(actIdx, 'truth', e.target.value)
                                            }
                                            className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full h-14 resize-none font-normal normal-case"
                                            disabled={isExecutingDirective}
                                        />
                                    </label>
                                    <label className="space-y-1 block md:col-span-2 text-xs text-purple-800 font-bold uppercase font-mono">
                                        Public Cover Story
                                        <textarea
                                            value={String(act.details.public_cover_story ?? '')}
                                            onChange={(e) =>
                                                onUpdateDetail(
                                                    actIdx,
                                                    'public_cover_story',
                                                    e.target.value
                                                )
                                            }
                                            className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full h-14 resize-none font-normal normal-case"
                                            disabled={isExecutingDirective}
                                        />
                                    </label>
                                </div>
                            )}

                            {['ADD_LORE', 'MODIFY_LORE'].includes(act.action_type) && (
                                <div className="grid grid-cols-1 gap-3">
                                    <label className="space-y-1 block text-xs text-purple-800 font-bold uppercase font-mono">
                                        Topic
                                        <div className="flex gap-1.5">
                                            <input
                                                type="text"
                                                value={String(act.details.topic || '')}
                                                onChange={(e) =>
                                                    onUpdateDetail(actIdx, 'topic', e.target.value)
                                                }
                                                className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-normal normal-case"
                                                disabled={isExecutingDirective}
                                            />
                                            {act.action_type === 'MODIFY_LORE' &&
                                                renderEntityPicker(
                                                    (() => {
                                                        const mem = (story as { memory?: import('@/types').UnifiedStoryMemory }).memory;
                                                        if (mem?.version === 1) {
                                                            return mem.canon_entries
                                                                .filter((c) => c.status === 'active')
                                                                .map((c) => ({
                                                                    value: c.topic || c.category,
                                                                    label: c.topic || c.category
                                                                }));
                                                        }
                                                        return (story.lore || []).map((l) => ({
                                                            value: l.topic,
                                                            label: l.topic
                                                        }));
                                                    })(),
                                                    (val) => onUpdateDetail(actIdx, 'topic', val),
                                                    'Pick canon topic',
                                                    isExecutingDirective
                                                )}
                                        </div>
                                    </label>
                                    <label className="space-y-1 block text-xs text-purple-800 font-bold uppercase font-mono">
                                        Detail
                                        <textarea
                                            value={String(act.details.detail ?? '')}
                                            onChange={(e) =>
                                                onUpdateDetail(actIdx, 'detail', e.target.value)
                                            }
                                            className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full h-24 resize-none font-normal normal-case"
                                            disabled={isExecutingDirective}
                                        />
                                    </label>
                                </div>
                            )}

                            {act.action_type === 'ADD_CONTINUITY_FACT' && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    {(
                                        [
                                            ['key', 'Fact key'],
                                            ['value', 'Fact value'],
                                            ['category', 'Category (default Directive)'],
                                            ['entity_name', 'Character name (optional)']
                                        ] as const
                                    ).map(([field, label]) => (
                                        <label
                                            key={field}
                                            className="space-y-1 block text-xs text-azure-800 font-bold uppercase font-mono"
                                        >
                                            {label}
                                            <input
                                                type="text"
                                                value={String(act.details[field] ?? '')}
                                                onChange={(e) =>
                                                    onUpdateDetail(actIdx, field, e.target.value)
                                                }
                                                className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-normal normal-case"
                                                disabled={isExecutingDirective}
                                            />
                                        </label>
                                    ))}
                                </div>
                            )}

                            {act.action_type === 'MODIFY_STORY_METADATA' && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    {(
                                        [
                                            ['title', 'Title', 'input'],
                                            ['genre', 'Genre', 'input'],
                                            ['mood', 'Mood', 'input'],
                                            ['themes', 'Themes', 'input'],
                                            ['author_note', "Author's Note (Global Steering)", 'textarea'],
                                            ['concept', 'Concept', 'textarea'],
                                            ['heart_of_the_dilemma', 'Central Human Dilemma', 'textarea'],
                                            ['status_quo', 'Status Quo', 'textarea'],
                                            ['inciting_incident', 'Inciting Incident', 'textarea'],
                                            ['core_thematic_argument', 'Core Thematic Argument', 'textarea'],
                                            ['synthesized_authorial_persona', 'Authorial Persona', 'textarea']
                                        ] as const
                                    )
                                        .filter(
                                            ([field]) =>
                                                act.details[field] !== undefined ||
                                                ['title', 'author_note', 'concept'].includes(field)
                                        )
                                        .map(([field, label, kind]) => (
                                            <label
                                                key={field}
                                                className={`space-y-1 block text-xs text-purple-800 font-bold uppercase font-mono ${kind === 'textarea' ? 'md:col-span-2' : ''}`}
                                            >
                                                {label}
                                                {kind === 'textarea' ? (
                                                    <textarea
                                                        value={String(act.details[field] ?? '')}
                                                        onChange={(e) =>
                                                            onUpdateDetail(
                                                                actIdx,
                                                                field,
                                                                e.target.value
                                                            )
                                                        }
                                                        className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full h-16 resize-none font-normal normal-case"
                                                        disabled={isExecutingDirective}
                                                    />
                                                ) : (
                                                    <input
                                                        type="text"
                                                        value={String(act.details[field] ?? '')}
                                                        onChange={(e) =>
                                                            onUpdateDetail(
                                                                actIdx,
                                                                field,
                                                                e.target.value
                                                            )
                                                        }
                                                        className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-mono normal-case"
                                                        disabled={isExecutingDirective}
                                                    />
                                                )}
                                            </label>
                                        ))}
                                </div>
                            )}
        </>
    );
}
