/**
 * @module views/settings/SettingsPicturesTab
 * Pictures tab (`settingsTab === 'pictures'`): the style of the open story, and the service that
 * draws covers, portraits and scenes.
 */

import React, { useId } from 'react';
import { ArrowUpRight, ProviderSelect, SettingGroup, SettingRow } from '@/components';
import { CLOUD_API_URLS, DEFAULT_IMAGE_MODELS } from '@/config';
import { SettingsComfy } from './SettingsComfy';
import { SettingsImageModel, type CloudImageProvider } from './SettingsImageModel';
import { SettingsImageStyles } from './SettingsImageStyles';
import type { SettingsPicturesTabProps } from './settingsTypes';

const SERVICE = 'Picture service';
const SERVICES = [
    { id: 'gemini', label: 'Gemini' },
    { id: 'openrouter', label: 'OpenRouter' },
    { id: 'openai', label: 'OpenAI' },
    { id: 'comfyui', label: 'ComfyUI, on this computer' }
];

const KEY_PAGES: Record<CloudImageProvider, string> = {
    gemini: CLOUD_API_URLS.geminiApiKeysPage,
    openrouter: CLOUD_API_URLS.openRouterKeysPage,
    openai: CLOUD_API_URLS.openAiKeysPage
};

function PictureKey({
    settings,
    provider
}: {
    settings: SettingsPicturesTabProps;
    provider: CloudImageProvider;
}) {
    const { imageApiKey, setImageApiKey } = settings;
    const name = SERVICES.find(({ id }) => id === provider)?.label;
    const shared =
        provider === 'gemini' ? settings.apiKey : provider === 'openrouter' ? settings.openRouterKey : '';
    const hasShared = Boolean(shared.trim());
    const isMissing = !hasShared && !imageApiKey.trim();
    const id = useId();
    return (
        <div className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-3">
                <label htmlFor={id} className="font-bold text-ink-700">
                    {name} API key
                </label>
                {isMissing && (
                    <a
                        href={KEY_PAGES[provider]}
                        target="_blank"
                        rel="noreferrer"
                        className="max-md:py-3.5 max-md:-my-3.5 flex items-center gap-1 font-semibold text-gold-ink hover:underline"
                    >
                        Get a key <ArrowUpRight size={13} aria-hidden="true" />
                    </a>
                )}
            </div>
            <input
                id={id}
                type="password"
                autoComplete="off"
                value={imageApiKey}
                onChange={(e) => setImageApiKey(e.target.value)}
                aria-describedby={isMissing ? `${id}-note` : undefined}
                placeholder={hasShared ? 'Same as in Models' : ''}
                className="w-full min-h-11 md:min-h-[2.25rem] bg-surface border border-edge-strong rounded-lg px-3 text-xs max-md:text-base font-mono text-ink-900 focus:border-gold outline-none placeholder:font-sans"
            />
            {isMissing && (
                <p id={`${id}-note`} className="text-ink-700">
                    No pictures can be made without one
                </p>
            )}
        </div>
    );
}

export const SettingsPicturesTab: React.FC<SettingsPicturesTabProps> = (props) => {
    const { imageProvider, setImageProvider, setImageModel } = props;
    const isComfy = imageProvider === 'comfyui';
    const provider = imageProvider as CloudImageProvider;

    const pickService = (id: string) => {
        setImageProvider(id);
        if (id === 'comfyui') return;
        const listed = id === 'gemini' ? props.geminiImageModelsList : props.openRouterImageModelsList;
        setImageModel((id !== 'openai' && listed[0]?.id) || DEFAULT_IMAGE_MODELS[id as CloudImageProvider]);
    };

    return (
        <div className="space-y-8 animate-fade-in">
            <SettingsImageStyles {...props} />
            <SettingGroup>
                <SettingRow
                    title={SERVICE}
                    below={!isComfy && <PictureKey key={provider} settings={props} provider={provider} />}
                >
                    <ProviderSelect
                        name={SERVICE}
                        value={imageProvider}
                        options={SERVICES}
                        onChange={pickService}
                    />
                </SettingRow>
                {isComfy ? (
                    <SettingsComfy {...props} />
                ) : (
                    <SettingsImageModel key={provider} settings={props} provider={provider} />
                )}
            </SettingGroup>
        </div>
    );
};
