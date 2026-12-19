/**
 * @module components/cards/CharacterCardHeader
 * Dossier header: portrait with generate/upload/remove controls, inline name/role editing, corner-role tags.
 */

import { Maximize2 } from '@/components/icons';
import { CORNER_ROLE_OPTIONS, cornerRoleLabel, STORY_ROLE_PRESETS } from '@/config';
import { EditButton } from '../common/EditButton';
import { InlineChoiceField } from '../common/InlineChoiceField';
import { CharacterPortrait } from './CharacterPortrait';
import type { CharacterCardProps } from './CharacterCard';

const TAG_CLASS =
    'text-[0.625rem] uppercase font-mono font-bold border px-2 py-0.5 rounded-full break-words min-w-0';

type CharacterCardHeaderProps = Pick<
    CharacterCardProps,
    | 'c'
    | 'onEdit'
    | 'onEditInline'
    | 'onRead'
    | 'onRemovePortrait'
    | 'onGeneratePortrait'
    | 'onUploadPortrait'
    | 'portraitSrc'
    | 'portraitLoading'
>;

export function CharacterCardHeader({
    c,
    onEdit,
    onEditInline,
    onRead,
    onRemovePortrait,
    onGeneratePortrait,
    onUploadPortrait,
    portraitSrc,
    portraitLoading = false,
}: CharacterCardHeaderProps) {
if (!c) return null;

    return (
            <div className="p-5 border-b border-edge bg-inset grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-3">
                <CharacterPortrait
                    name={c.name || ''}
                    src={portraitSrc}
                    loading={portraitLoading}
                    onGenerate={onGeneratePortrait && (() => onGeneratePortrait(c))}
                    onUpload={onUploadPortrait && ((file) => onUploadPortrait(c, file))}
                    onRemove={onRemovePortrait && (() => onRemovePortrait(c))}
                />
                <div className="flex-1 min-w-0 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                            {onEditInline ? (
                                <InlineChoiceField
                                    label="Name"
                                    value={c.name || ''}
                                    onCommit={(next) => onEditInline('name', next)}
                                    className="text-lg font-bold font-serif text-ink-900 px-1 -mx-1"
                                />
                            ) : (
                                <h3 className="text-lg font-bold font-serif text-ink-900 break-words min-w-0">
                                    {c.name}
                                </h3>
                            )}
                        </div>
                        {onRead && (
                            <button
                                type="button"
                                onClick={() => onRead()}
                                aria-label={`Open ${c.name}`}
                                title="Open"
                                className="character-read shrink-0 w-10 h-10 flex items-center justify-center rounded-xl text-ink-600 bg-surface border border-edge-strong hover:bg-wash hover:text-ink-900 transition-colors"
                            >
                                <Maximize2 size={15} />
                            </button>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        {onEditInline ? (
                            <>
                                <InlineChoiceField
                                    label="Role"
                                    value={c.role || ''}
                                    placeholder="Role"
                                    options={STORY_ROLE_PRESETS}
                                    onCommit={(next) => onEditInline('role', next)}
                                    className={`${TAG_CLASS} text-ink-600 bg-inset border-edge-strong`}
                                />
                                <InlineChoiceField
                                    label="Four-Corner role"
                                    value={c.corner_role || ''}
                                    placeholder="Four-Corner role"
                                    options={CORNER_ROLE_OPTIONS}
                                    allowCustom={false}
                                    onCommit={(next) => onEditInline('corner_role', next)}
                                    className={`${TAG_CLASS} text-gold-ink bg-gold-tint border-gold-edge`}
                                />
                            </>
                        ) : (
                            <>
                                <span className={`${TAG_CLASS} text-ink-600 bg-inset border-edge-strong`}>
                                    {c.role}
                                </span>
                                <span className={`${TAG_CLASS} text-gold-ink bg-gold-tint border-gold-edge`}>
                                    {cornerRoleLabel(c.corner_role)}
                                </span>
                            </>
                        )}
                    </div>
                    {Array.isArray(c.aliases) && c.aliases.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[0.6875rem] text-ink-600">
                            <span className="font-mono text-[0.625rem] uppercase text-ink-500 font-semibold">
                                Known as:
                            </span>
                            {c.aliases.map((alias) => (
                                <span
                                    key={alias}
                                    className="px-2 py-0.5 rounded-full bg-surface border border-edge text-ink-700 font-medium"
                                >
                                    {alias}
                                </span>
                            ))}
                            {onEdit && (
                                <EditButton
                                    className="p-1 min-w-6 min-h-6 shrink-0"
                                    title="Aliases (comma-separated)"
                                    value={c.aliases.join(', ')}
                                    onSave={() =>
                                        onEdit(
                                            'aliases',
                                            'Known As / Aliases (comma-separated)',
                                            (c.aliases || []).join(', ')
                                        )
                                    }
                                />
                            )}
                        </div>
                    )}
                </div>
                {c.summary && (
                    <div className="character-summary col-span-2 md:col-span-1 md:col-start-2 flex items-start gap-2">
                        <p className="text-sm text-ink-600 leading-relaxed min-w-0 max-w-prose">{c.summary}</p>
                        {onEdit && (
                            <EditButton
                                className="p-1 min-w-6 min-h-6 shrink-0"
                                title="Summary"
                                value={c.summary || ''}
                                onSave={() => onEdit('summary', 'Summary', c.summary || '')}
                            />
                        )}
                    </div>
                )}
            </div>
    );
}
