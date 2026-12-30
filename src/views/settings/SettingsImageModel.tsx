/**
 * @module views/settings/SettingsImageModel
 * The picture model of a cloud service: the ones it lists, or any other by its id.
 */

import { useState } from 'react';
import { RefreshCw, SettingMenu, SettingRow } from '@/components';
import {
    DEFAULT_GEMINI_IMAGE_MODELS,
    DEFAULT_IMAGE_MODELS,
    DEFAULT_OPENROUTER_IMAGE_MODELS,
    OPENAI_IMAGE_MODELS
} from '@/config';
import type { SettingsPicturesTabProps } from './settingsTypes';

const OTHER = '__other__';

export type CloudImageProvider = keyof typeof DEFAULT_IMAGE_MODELS;

interface Choice {
    id: string;
    label: string;
}

const orElse = <T,>(found: readonly T[], shipped: readonly T[]): readonly T[] =>
    found.length > 0 ? found : shipped;

function choicesOf(props: SettingsPicturesTabProps, provider: CloudImageProvider): Choice[] {
    if (provider === 'openai') return OPENAI_IMAGE_MODELS.map(({ id, name }) => ({ id, label: name }));
    if (provider === 'gemini') {
        return orElse(props.geminiImageModelsList, DEFAULT_GEMINI_IMAGE_MODELS).map((model) => ({
            id: model.id,
            label: model.name || model.id
        }));
    }
    if (props.openRouterImageModelsList.length > 0) {
        return props.openRouterImageModelsList.map(({ id, name, costLabel }) => ({
            id,
            label: costLabel ? `${name}, ${costLabel}` : name
        }));
    }
    return DEFAULT_OPENROUTER_IMAGE_MODELS.map(({ id, name }) => ({ id, label: name }));
}

interface SettingsImageModelProps {
    settings: SettingsPicturesTabProps;
    provider: CloudImageProvider;
}

export function SettingsImageModel({ settings, provider }: SettingsImageModelProps) {
    const { imageModel, setImageModel, isFetchingImageModels } = settings;
    const choices = choicesOf(settings, provider);
    const isListed = choices.some(({ id }) => id === imageModel);
    const [isOther, setIsOther] = useState(false);
    const showsField = isOther || !isListed;
    const price =
        provider === 'openrouter' &&
        settings.openRouterImageModelsList.find(({ id }) => id === imageModel)?.costDetail;
    const refresh =
        provider === 'gemini'
            ? settings.fetchGeminiImageModels
            : provider === 'openrouter'
              ? settings.fetchOpenRouterImageModels
              : null;

    return (
        <SettingRow
            title="Model"
            below={
                <div className="space-y-2">
                    <SettingMenu
                        isWide
                        name="Picture model"
                        value={showsField ? OTHER : imageModel}
                        onChange={(id) => {
                            setIsOther(id === OTHER);
                            if (id !== OTHER) setImageModel(id);
                        }}
                    >
                        {choices.map(({ id, label }) => (
                            <option key={id} value={id}>
                                {label}
                            </option>
                        ))}
                        <option value={OTHER}>Another model</option>
                    </SettingMenu>
                    {showsField && (
                        <input
                            type="text"
                            aria-label="Id of the picture model"
                            value={imageModel}
                            onChange={(e) => {
                                // An id that is also in the list keeps the field while it is typed.
                                setIsOther(true);
                                setImageModel(e.target.value);
                            }}
                            placeholder={DEFAULT_IMAGE_MODELS[provider]}
                            className="w-full min-h-11 md:min-h-[2.25rem] bg-surface border border-edge-strong rounded-lg px-3 text-xs max-md:text-base font-mono text-ink-900 focus:border-gold outline-none"
                        />
                    )}
                    {price && <p className="text-xs text-ink-500 tabular-nums">{price}</p>}
                </div>
            }
        >
            {refresh && (
                <button
                    type="button"
                    onClick={() => void refresh(true)}
                    disabled={isFetchingImageModels}
                    className="min-h-11 md:min-h-0 text-xs text-gold-ink hover:text-ink-900 font-semibold flex items-center gap-1 cursor-pointer"
                >
                    <RefreshCw
                        size={12}
                        aria-hidden="true"
                        className={isFetchingImageModels ? 'animate-spin' : ''}
                    />
                    Update list
                </button>
            )}
        </SettingRow>
    );
}
