/**
 * @module views/settings/SettingsImageStyles
 * The style that the cover, portraits and scene pictures of the open story are drawn in, and the
 * author's own styles. The form is open while a style is added or edited; what is typed is kept
 * when the tab is left.
 */

import { useEffect, useRef } from 'react';
import { CollapsibleProse, Edit3, Plus, SettingGroup, SettingMenu, SettingRow } from '@/components';
import { DEFAULT_IMAGE_STYLES, IMAGE_STYLE_CATEGORIES } from '@/config';
import { hasStoryStarted } from '@/domain/lifecycle';
import { parseMarkdown } from '@/utils';
import type { SettingsCustomImageStyle, SettingsPicturesTabProps } from './settingsTypes';

const FIELD =
    'w-full bg-surface border border-edge-strong rounded-xl px-3 py-2 min-h-11 md:min-h-0 text-sm font-normal text-ink-900 focus:border-gold outline-none transition-colors';
const BUTTON =
    'min-h-11 md:min-h-[2.375rem] px-4 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer';
const PLAIN = `${BUTTON} bg-surface hover:bg-lift border border-edge-strong text-ink-800`;

/** Marks the button that opens the form for a style that is not there yet. */
const NEW = 'new';

type SettingsImageStylesProps = Pick<
    SettingsPicturesTabProps,
    | 'story'
    | 'setStory'
    | 'customImageStyles'
    | 'setCustomImageStyles'
    | 'imageStyleDraft'
    | 'setImageStyleDraft'
    | 'requestConfirm'
    | 'showToast'
>;

function StyleForm(props: SettingsImageStylesProps & { draft: SettingsCustomImageStyle }) {
    const { draft, setImageStyleDraft, customImageStyles, setCustomImageStyles, setStory, showToast } = props;
    const isNew = !draft.id;
    const hasStory = hasStoryStarted(props.story);
    const close = () => setImageStyleDraft(null);
    const save = () => {
        const name = draft.name.trim();
        const description = draft.description.trim();
        if (!name || !description) {
            showToast('A style needs a name and a description', 'warning');
            return;
        }
        const style = { id: draft.id || `custom_${Date.now()}`, name, description };
        if (isNew) {
            setCustomImageStyles([...customImageStyles, style]);
            // A style is made to be used, so the open story takes it.
            if (hasStory) setStory((prev) => ({ ...prev, imageStyle: style.id }));
        } else {
            setCustomImageStyles(customImageStyles.map((s) => (s.id === style.id ? style : s)));
        }
        showToast(
            !isNew
                ? `“${name}” saved`
                : hasStory
                  ? `“${name}” added, and used in this story`
                  : `“${name}” added`,
            'success'
        );
        close();
    };
    const remove = () =>
        props.requestConfirm({
            title: `Delete “${draft.name}”?`,
            message: 'Stories in this style go back to none. The pictures you have stay as they are.',
            confirmLabel: 'Delete',
            danger: true,
            onConfirm: () => {
                setCustomImageStyles(customImageStyles.filter((s) => s.id !== draft.id));
                setStory((prev) => (prev.imageStyle === draft.id ? { ...prev, imageStyle: 'none' } : prev));
                close();
            }
        });
    return (
        <div className="py-5 space-y-4">
            <label className="block space-y-1 text-xs font-bold text-ink-700">
                <span className="block">Name</span>
                <input
                    type="text"
                    autoFocus
                    value={draft.name}
                    onChange={(e) => setImageStyleDraft({ ...draft, name: e.target.value })}
                    placeholder="Modern retro"
                    className={FIELD}
                />
            </label>
            <label className="block space-y-1 text-xs font-bold text-ink-700">
                <span className="block">What it looks like</span>
                <textarea
                    rows={3}
                    value={draft.description}
                    onChange={(e) => setImageStyleDraft({ ...draft, description: e.target.value })}
                    placeholder="High contrast, neon colours, thick outlines"
                    className={`${FIELD} leading-relaxed`}
                />
            </label>
            <div className="flex flex-wrap items-center gap-2">
                {!isNew && (
                    <button
                        type="button"
                        onClick={remove}
                        className={`${BUTTON} text-blush-700 hover:bg-blush-tint -ml-4`}
                    >
                        Delete
                    </button>
                )}
                <button type="button" onClick={close} className={`${PLAIN} ml-auto`}>
                    Cancel
                </button>
                <button
                    type="button"
                    onClick={save}
                    className={`${BUTTON} bg-btn hover:bg-btn-hover text-btn-ink shadow-sm`}
                >
                    {isNew ? 'Add style' : 'Save'}
                </button>
            </div>
        </div>
    );
}

export function SettingsImageStyles(props: SettingsImageStylesProps) {
    const { story, setStory, customImageStyles, imageStyleDraft: draft, setImageStyleDraft } = props;
    const styles = [...DEFAULT_IMAGE_STYLES, ...customImageStyles];
    const chosen = styles.find(({ id }) => id === story.imageStyle) ?? DEFAULT_IMAGE_STYLES[0];
    const title = story.title ? `Style in “${story.title}”` : 'Style in this story';

    const saved = draft?.id ? customImageStyles.find(({ id }) => id === draft.id) : undefined;
    const hasChanges = Boolean(
        draft && (draft.name !== (saved?.name ?? '') || draft.description !== (saved?.description ?? ''))
    );
    const edit = (style: SettingsCustomImageStyle) => {
        if (!hasChanges) return setImageStyleDraft(style);
        props.requestConfirm({
            title: 'Discard what you typed?',
            message: `The open style is not saved. “${style.name}” takes its place.`,
            confirmLabel: 'Discard',
            danger: true,
            onConfirm: () => setImageStyleDraft(style)
        });
    };

    // The form took the place of its row or of "New style". Closed, it hands the focus back.
    const card = useRef<HTMLDivElement>(null);
    const openId = draft ? draft.id || NEW : null;
    const lastOpenId = useRef(openId);
    useEffect(() => {
        const closedId = openId === null ? lastOpenId.current : null;
        lastOpenId.current = openId;
        if (closedId === null) return;
        const openers = [...(card.current?.querySelectorAll<HTMLButtonElement>('button[data-opens]') ?? [])];
        (openers.find((b) => b.dataset.opens === closedId) ?? openers.at(-1))?.focus();
    }, [openId]);

    return (
        <div ref={card}>
            <SettingGroup>
                {hasStoryStarted(story) && (
                    <SettingRow
                        title={title}
                        below={
                            // An own style says it in its row.
                            !customImageStyles.some(({ id }) => id === chosen.id) &&
                            chosen.description && (
                                <CollapsibleProse
                                    key={chosen.id}
                                    html={parseMarkdown(chosen.description)}
                                    className="text-[0.8125rem] leading-relaxed text-ink-600"
                                />
                            )
                        }
                    >
                        <SettingMenu
                            name={title}
                            value={chosen.id}
                            onChange={(imageStyle) => setStory((prev) => ({ ...prev, imageStyle }))}
                        >
                            {DEFAULT_IMAGE_STYLES.filter(({ category }) => !category).map(({ id, name }) => (
                                <option key={id} value={id}>
                                    {name}
                                </option>
                            ))}
                            {customImageStyles.length > 0 && (
                                <optgroup label="Your own">
                                    {customImageStyles.map(({ id, name }) => (
                                        <option key={id} value={id}>
                                            {name}
                                        </option>
                                    ))}
                                </optgroup>
                            )}
                            {IMAGE_STYLE_CATEGORIES.map((category) => (
                                <optgroup key={category} label={category}>
                                    {DEFAULT_IMAGE_STYLES.filter((style) => style.category === category).map(
                                        ({ id, name }) => (
                                            <option key={id} value={id}>
                                                {name}
                                            </option>
                                        )
                                    )}
                                </optgroup>
                            ))}
                        </SettingMenu>
                    </SettingRow>
                )}
                {customImageStyles.map((style) =>
                    draft?.id === style.id ? (
                        <StyleForm key={style.id} {...props} draft={draft} />
                    ) : (
                        <button
                            key={style.id}
                            type="button"
                            data-opens={style.id}
                            onClick={() => edit(style)}
                            title={`Edit ${style.name}`}
                            className="group w-full py-4 text-left flex items-start gap-3 cursor-pointer"
                        >
                            <span className="flex-1 min-w-0">
                                <span className="block text-sm font-semibold text-ink-900">{style.name}</span>
                                <span className="block text-[0.8125rem] text-ink-500 line-clamp-2">
                                    {style.description}
                                </span>
                            </span>
                            <Edit3
                                size={14}
                                aria-hidden="true"
                                className="mt-1 shrink-0 text-ink-400 group-hover:text-gold-ink"
                            />
                        </button>
                    )
                )}
                {draft && !draft.id && <StyleForm {...props} draft={draft} />}
                {!draft && (
                    <div className="py-3">
                        <button
                            type="button"
                            data-opens={NEW}
                            onClick={() => setImageStyleDraft({ id: '', name: '', description: '' })}
                            className={PLAIN}
                        >
                            <Plus size={14} aria-hidden="true" /> New style
                        </button>
                    </div>
                )}
            </SettingGroup>
        </div>
    );
}
