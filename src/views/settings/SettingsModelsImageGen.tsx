/**
 * @module views/settings/SettingsModelsImageGen
 * Image generation settings: Gemini/OpenRouter image models and ComfyUI connection.
 */

import { ChevronDown, RefreshCw } from '@/components';
import { DEFAULT_GEMINI_IMAGE_MODELS, DEFAULT_IMAGE_MODELS, DEFAULT_OPENROUTER_IMAGE_MODELS, DEFAULT_SERVICE_URLS } from '@/config';
import type { SettingsModelsTabProps } from './settingsTypes';
import { ComfyConnection } from './ComfyConnection';
import { OpenAiImageModel } from './OpenAiImageModel';

type SettingsModelsImageGenProps = Pick<
    SettingsModelsTabProps,
    | 'imageProvider'
    | 'setImageProvider'
    | 'imageModel'
    | 'setImageModel'
    | 'imageApiKey'
    | 'setImageApiKey'
    | 'geminiImageModelsList'
    | 'fetchGeminiImageModels'
    | 'openRouterImageModelsList'
    | 'fetchOpenRouterImageModels'
    | 'isFetchingImageModels'
    | 'comfyUrl'
    | 'setComfyUrl'
    | 'comfyRefreshId'
    | 'comfyStatus'
    | 'comfyOptions'
    | 'refreshComfyInfo'
    | 'setSettingsTab'
    | 'comfyUnet'
    | 'setComfyUnet'
    | 'comfyClip'
    | 'setComfyClip'
    | 'comfyVae'
    | 'setComfyVae'
    | 'comfyLora'
    | 'setComfyLora'
    | 'comfySampler'
    | 'setComfySampler'
    | 'comfyScheduler'
    | 'setComfyScheduler'
    | 'comfyLoraStrength'
    | 'setComfyLoraStrength'
    | 'comfySteps'
    | 'setComfySteps'
    | 'comfyCfg'
    | 'setComfyCfg'
    | 'comfyTimeoutSec'
    | 'setComfyTimeoutSec'
>;

export function SettingsModelsImageGen({
    imageProvider,
    setImageProvider,
    imageModel,
    setImageModel,
    imageApiKey,
    setImageApiKey,
    geminiImageModelsList,
    fetchGeminiImageModels,
    openRouterImageModelsList,
    fetchOpenRouterImageModels,
    isFetchingImageModels,
    comfyUrl,
    setComfyUrl,
    comfyRefreshId,
    comfyStatus,
    comfyOptions,
    refreshComfyInfo,
    setSettingsTab,
    comfyUnet,
    setComfyUnet,
    comfyClip,
    setComfyClip,
    comfyVae,
    setComfyVae,
    comfyLora,
    setComfyLora,
    comfySampler,
    setComfySampler,
    comfyScheduler,
    setComfyScheduler,
    comfyLoraStrength,
    setComfyLoraStrength,
    comfySteps,
    setComfySteps,
    comfyCfg,
    setComfyCfg,
    comfyTimeoutSec,
    setComfyTimeoutSec,
}: SettingsModelsImageGenProps) {
    const availableGeminiImageModels =
        geminiImageModelsList.length > 0 ? geminiImageModelsList : DEFAULT_GEMINI_IMAGE_MODELS;
    const isKnownGeminiImageModel = availableGeminiImageModels.some((m) => m.id === imageModel);
    const availableOpenRouterImageModels =
        openRouterImageModelsList.length > 0
            ? openRouterImageModelsList
            : DEFAULT_OPENROUTER_IMAGE_MODELS;
    const isKnownOpenRouterImageModel = availableOpenRouterImageModels.some(
        (m) => m.id === imageModel
    );
    const selectedOpenRouterImageModel =
        openRouterImageModelsList.find((m) => m.id === imageModel) || null;

    const comfySelectFields: Array<{
        id: 'unet' | 'clip' | 'vae' | 'lora' | 'sampler' | 'scheduler';
        label: string;
        value: string;
        set: (v: string) => void;
    }> = [
        { id: 'unet', label: 'Diffusion model', value: comfyUnet, set: setComfyUnet },
        { id: 'clip', label: 'Text encoder', value: comfyClip, set: setComfyClip },
        { id: 'vae', label: 'VAE', value: comfyVae, set: setComfyVae },
        { id: 'lora', label: 'LoRA', value: comfyLora, set: setComfyLora },
        { id: 'sampler', label: 'Sampler', value: comfySampler, set: setComfySampler },
        { id: 'scheduler', label: 'Scheduler', value: comfyScheduler, set: setComfyScheduler }
    ];

    const comfyNumberFields = [
        { id: 'lora-strength', label: 'LoRA strength', value: comfyLoraStrength, set: setComfyLoraStrength, min: undefined, step: 0.1 },
        { id: 'steps', label: 'Steps', value: comfySteps, set: setComfySteps, min: 1, step: 1 },
        { id: 'cfg', label: 'CFG', value: comfyCfg, set: setComfyCfg, min: 0, step: 0.1 },
        { id: 'timeout', label: 'Timeout (seconds)', value: comfyTimeoutSec, set: setComfyTimeoutSec, min: 1, step: 1 }
    ];

    return (
            <div className="pt-6 border-t border-edge-strong space-y-4">
                <div className="flex justify-between items-center">
                    <label className="block text-xs font-bold text-ink-700 uppercase tracking-wider font-mono">
                        Image Generation Settings
                    </label>
                </div>
                <p className="text-xs text-ink-500">
                    Configure your image generation API, models, and story art style.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className="flex items-center min-h-[2.25rem] text-xs font-bold text-ink-700 mb-1 font-mono">
                            Image API Provider
                        </label>
                        <div className="relative">
                            <select
                                value={imageProvider}
                                onChange={(e) => {
                                    const prov = e.target.value;
                                    setImageProvider(prov);
                                    if (prov === 'gemini') {
                                        const geminiDefault =
                                            geminiImageModelsList[0]?.id || DEFAULT_IMAGE_MODELS.gemini;
                                        setImageModel(geminiDefault);
                                    } else if (prov === 'openrouter') {
                                        setImageModel(
                                            openRouterImageModelsList[0]?.id ||
                                                DEFAULT_IMAGE_MODELS.openrouter
                                        );
                                    } else if (prov === 'openai') {
                                        setImageModel(DEFAULT_IMAGE_MODELS.openai);
                                    }
                                }}
                                className="w-full bg-inset border border-edge-strong rounded-xl px-3.5 py-2 text-xs text-ink-800 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none appearance-none transition-colors cursor-pointer"
                            >
                                <option value="gemini">Gemini (Nano Banana / Native Image)</option>
                                <option value="openrouter">OpenRouter (SDXL/Flux/etc.)</option>
                                <option value="openai">OpenAI (GPT Image)</option>
                                <option value="comfyui">ComfyUI (local, Krea 2)</option>
                            </select>
                            <ChevronDown
                                className="absolute right-3 top-2.5 text-ink-400 pointer-events-none"
                                size={14}
                            />
                        </div>
                    </div>

                    {imageProvider !== 'comfyui' && (
                        <div>
                            <div className="flex items-center justify-between min-h-[2.25rem] mb-1">
                                <label className="block text-xs font-bold text-ink-700 font-mono">Image Model</label>
                                {(imageProvider === 'gemini' || imageProvider === 'openrouter') && (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            imageProvider === 'gemini'
                                                ? fetchGeminiImageModels(true)
                                                : fetchOpenRouterImageModels(true)
                                        }
                                        disabled={isFetchingImageModels}
                                        className="text-xs text-gold-ink hover:text-gold flex items-center gap-1 font-mono cursor-pointer transition-colors min-h-[2.25rem] py-1 px-2.5 rounded-lg hover:bg-gold-tint/50"
                                        title={
                                            imageProvider === 'gemini'
                                                ? 'Fetch available image models on the fly from Gemini API'
                                                : 'Fetch live text-to-image models and pricing from OpenRouter'
                                        }
                                    >
                                        <RefreshCw
                                            size={11}
                                            className={isFetchingImageModels ? 'animate-spin text-gold-ink' : ''}
                                        />
                                        <span>{isFetchingImageModels ? 'Fetching...' : 'Fetch Models'}</span>
                                    </button>
                                )}
                            </div>

                            {imageProvider === 'gemini' ? (
                                <div className="space-y-2">
                                    <div className="relative">
                                        <select
                                            value={isKnownGeminiImageModel ? imageModel : '__custom__'}
                                            onChange={(e) => {
                                                const val = e.target.value;
                                                if (val !== '__custom__') {
                                                    setImageModel(val);
                                                }
                                            }}
                                            className="w-full bg-inset border border-edge-strong rounded-xl px-3.5 py-2 text-xs text-ink-800 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none appearance-none transition-colors cursor-pointer"
                                        >
                                            {availableGeminiImageModels.map((m) => (
                                                <option key={m.id} value={m.id}>
                                                    {m.name || m.id}
                                                </option>
                                            ))}
                                            <option value="__custom__">Custom / Other Model ID...</option>
                                        </select>
                                        <ChevronDown
                                            className="absolute right-3 top-2.5 text-ink-400 pointer-events-none"
                                            size={14}
                                        />
                                    </div>
                                    {(!isKnownGeminiImageModel || imageModel === '__custom__') && (
                                        <input
                                            type="text"
                                            value={imageModel === '__custom__' ? '' : imageModel}
                                            onChange={(e) => setImageModel(e.target.value)}
                                            placeholder={`Enter custom Gemini model ID (e.g. ${DEFAULT_IMAGE_MODELS.gemini})`}
                                            className="w-full bg-inset border border-edge-strong rounded-xl px-3.5 py-2 text-xs text-ink-800 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none transition-colors font-mono"
                                        />
                                    )}
                                </div>
                            ) : imageProvider === 'openai' ? (
                                <OpenAiImageModel imageModel={imageModel} setImageModel={setImageModel} />
                            ) : (
                                <div className="space-y-2">
                                    <div className="relative">
                                        <select
                                            value={isKnownOpenRouterImageModel ? imageModel : '__custom__'}
                                            onChange={(e) => {
                                                const val = e.target.value;
                                                if (val !== '__custom__') {
                                                    setImageModel(val);
                                                }
                                            }}
                                            className="w-full bg-inset border border-edge-strong rounded-xl px-3.5 py-2 text-xs text-ink-800 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none appearance-none transition-colors cursor-pointer"
                                        >
                                            {availableOpenRouterImageModels.map((m) => (
                                                <option key={m.id} value={m.id}>
                                                    {'costLabel' in m && m.costLabel
                                                        ? `${m.name} — ${m.costLabel}`
                                                        : m.name}
                                                </option>
                                            ))}
                                            <option value="__custom__">Custom / Other Model ID...</option>
                                        </select>
                                        <ChevronDown
                                            className="absolute right-3 top-2.5 text-ink-400 pointer-events-none"
                                            size={14}
                                        />
                                    </div>
                                    {isFetchingImageModels && openRouterImageModelsList.length === 0 ? (
                                        <p className="text-[0.6875rem] text-ink-500">
                                            Fetching live OpenRouter text-to-image models &amp; pricing...
                                        </p>
                                    ) : selectedOpenRouterImageModel ? (
                                        <div className="text-[0.6875rem] bg-inset/70 border border-edge rounded-lg px-3 py-2 space-y-1">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-mono text-ink-600 truncate">
                                                    {selectedOpenRouterImageModel.id}
                                                </span>
                                                <span className="shrink-0 px-1.5 py-0.5 rounded bg-mist-100 border border-edge text-[0.625rem] font-mono text-ink-600">
                                                    {selectedOpenRouterImageModel.modality.replace(
                                                        '->',
                                                        ' → '
                                                    )}
                                                </span>
                                            </div>
                                            <p
                                                className={
                                                    selectedOpenRouterImageModel.isFree
                                                        ? 'font-medium text-emerald-600 dark:text-emerald-400'
                                                        : 'text-ink-600'
                                                }
                                            >
                                                {selectedOpenRouterImageModel.costDetail}
                                            </p>
                                        </div>
                                    ) : openRouterImageModelsList.length === 0 ? (
                                        <p className="text-[0.6875rem] text-ink-500">
                                            Click Fetch Models to load live OpenRouter text-to-image
                                            models and pricing.
                                        </p>
                                    ) : null}
                                    {(!isKnownOpenRouterImageModel || imageModel === '__custom__') && (
                                        <input
                                            type="text"
                                            value={imageModel === '__custom__' ? '' : imageModel}
                                            onChange={(e) => setImageModel(e.target.value)}
                                            placeholder={`e.g. ${DEFAULT_IMAGE_MODELS.openrouter}`}
                                            className="w-full bg-inset border border-edge-strong rounded-xl px-3.5 py-2 text-xs text-ink-800 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none transition-colors font-mono"
                                        />
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {imageProvider !== 'comfyui' && (
                    <div>
                        <label className="block text-xs font-bold text-ink-700 mb-1 font-mono">
                            {imageProvider === 'openai' ? 'OpenAI API Key' : 'Dedicated Image API Key (Optional)'}
                        </label>
                        <input
                            type="password"
                            value={imageApiKey}
                            onChange={(e) => setImageApiKey(e.target.value)}
                            className="w-full bg-inset border border-edge-strong rounded-xl px-3.5 py-2 text-xs text-ink-800 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none transition-colors"
                            placeholder={
                                imageProvider === 'openai'
                                    ? 'sk-...'
                                    : 'If blank, uses text provider key (Gemini/OpenRouter)'
                            }
                        />
                    </div>
                )}

                {imageProvider === 'comfyui' && (
                    <div className="p-4 bg-inset border border-edge-strong rounded-xl space-y-4">
                        <div>
                            <label htmlFor="comfy-url" className="block text-xs font-bold text-ink-700 mb-1 font-mono">
                                ComfyUI URL
                            </label>
                            <input
                                id="comfy-url"
                                type="text"
                                value={comfyUrl}
                                onChange={(e) => {
                                    comfyRefreshId.current++;
                                    setComfyUrl(e.target.value);
                                }}
                                className="w-full bg-inset border border-edge-strong rounded-xl px-3.5 py-2 text-xs text-ink-800 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none transition-colors font-mono"
                                placeholder={DEFAULT_SERVICE_URLS.comfyui}
                            />
                        </div>
                        <ComfyConnection
                            comfyUrl={comfyUrl}
                            comfyStatus={comfyStatus}
                            refreshComfyInfo={refreshComfyInfo}
                        />
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {comfySelectFields.map((field) => (
                                <div key={field.id}>
                                    <label
                                        htmlFor={`comfy-${field.id}`}
                                        className="block text-xs font-bold text-ink-700 mb-1 font-mono"
                                    >
                                        {field.label}
                                    </label>
                                    <div className="relative">
                                        <select
                                            id={`comfy-${field.id}`}
                                            value={field.value}
                                            onChange={(e) => field.set(e.target.value)}
                                            className="w-full bg-inset border border-edge-strong rounded-xl px-3.5 py-2 text-xs text-ink-800 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none appearance-none transition-colors cursor-pointer"
                                        >
                                            <option value="">{field.id === 'lora' ? 'None' : 'Choose...'}</option>
                                            {field.value && !comfyOptions[field.id].includes(field.value) && (
                                                <option value={field.value}>{field.value} (saved)</option>
                                            )}
                                            {comfyOptions[field.id].map((option) => (
                                                <option key={option} value={option}>
                                                    {option}
                                                </option>
                                            ))}
                                        </select>
                                        <ChevronDown
                                            className="absolute right-3 top-2.5 text-ink-400 pointer-events-none"
                                            size={14}
                                        />
                                    </div>
                                </div>
                            ))}
                            {comfyNumberFields.map((field) => (
                                <div key={field.id}>
                                    <label
                                        htmlFor={`comfy-${field.id}`}
                                        className="block text-xs font-bold text-ink-700 mb-1 font-mono"
                                    >
                                        {field.label}
                                    </label>
                                    <input
                                        id={`comfy-${field.id}`}
                                        type="number"
                                        value={field.value}
                                        min={field.min}
                                        step={field.step}
                                        onChange={(e) => field.set(Number(e.target.value))}
                                        className="w-full bg-inset border border-edge-strong rounded-xl px-3.5 py-2 text-xs text-ink-800 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none transition-colors font-mono"
                                    />
                                </div>
                            ))}
                        </div>
                    </div>
                )}
                <p className="text-xs text-ink-400 mt-2">
                    Looking for story art styles or custom visual presets? Manage them under the{' '}
                    <button
                        type="button"
                        onClick={() => setSettingsTab('appearance')}
                        className="text-gold-ink hover:underline font-semibold cursor-pointer"
                    >
                        Appearance
                    </button>{' '}
                    tab.
                </p>
            </div>
    );
}
