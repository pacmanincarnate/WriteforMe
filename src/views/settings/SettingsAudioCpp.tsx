/**
 * @module views/settings/SettingsAudioCpp
 * For those who set up Audio.cpp themselves: where it answers, what its models are called, and how
 * Drama-3 shares the work between the graphics card and the processor.
 */

import { useState } from 'react';
import { FoldRow, NumberField, SettingGroup, SettingMenu } from '@/components';
import {
    DEFAULT_AUDIO_DRAMA_SETTINGS,
    FIRST_AUDIO_CPP_TIER,
    tierOf,
    type AudioDramaSettings
} from '@/config';
import type { SettingsAudioTabProps } from './settingsTypes';

type Props = Pick<SettingsAudioTabProps, 'audioDramaSettings' | 'updateAudioDramaSetting'>;

const LABEL = 'min-w-0 space-y-1 text-[0.8125rem] font-medium text-ink-700';
const FIELD =
    'w-full min-h-11 md:min-h-[2.25rem] bg-surface border border-edge-strong rounded-lg px-3 text-xs max-md:text-base font-mono font-normal text-ink-900 focus:border-gold outline-none';

const FIRST_DRAMA_TIER = FIRST_AUDIO_CPP_TIER + 1;

/** `from` is the first tier that uses it: the music needs an address only. */
const TEXTS = [
    { key: 'studioBridgeUrl', label: 'Address of the audio studio', from: 0 },
    { key: 'audioCppUrl', label: 'Address of Audio.cpp', from: 0 },
    { key: 'breezeModelId', label: 'Breeze 2 model', from: FIRST_AUDIO_CPP_TIER },
    { key: 'dramaModelId', label: 'Drama-3 model', from: FIRST_DRAMA_TIER }
] as const;

const LOADING: Record<AudioDramaSettings['dramaOffloadProfile'], string> = {
    auto: 'Automatic',
    pinned_cache: 'Experts cached on the graphics card',
    resident_hybrid: 'Experts split with the processor',
    custom: 'Your own numbers'
};
const DECODER: Record<AudioDramaSettings['dramaCodecBackend'], string> = {
    same: 'Graphics card',
    cpu: 'Processor, saves 1.3 GB of video memory'
};
const CONTEXT_TOKENS = [4096, 6144, 8192, 12288];

const NUMBERS = [
    { key: 'dramaExpertCacheSize', label: 'Experts in the cache', min: 8, max: 256, loading: 'pinned_cache' },
    {
        key: 'dramaCpuExpertLayers',
        label: 'Layers on the processor',
        min: 0,
        max: 40,
        loading: 'resident_hybrid'
    },
    { key: 'dramaThreads', label: 'Processor threads', min: 1, max: 32, loading: '' }
] as const;

/** Taken over when the field is left, so that a half-typed address is not called. Empty is the default. */
function TextField(props: { value: string; fallback: string; onChange: (next: string) => void }) {
    const { value, fallback, onChange } = props;
    const [typed, setTyped] = useState<string | null>(null);
    const leave = () => {
        const next = (typed ?? value).trim() || fallback;
        if (next !== value) onChange(next);
        setTyped(null);
    };
    return (
        <input
            type="text"
            spellCheck={false}
            value={typed ?? value}
            placeholder={fallback}
            onChange={(e) => setTyped(e.target.value)}
            onBlur={leave}
            onKeyDown={(e) => e.key === 'Enter' && leave()}
            className={FIELD}
        />
    );
}

function DramaFields({ audioDramaSettings, updateAudioDramaSetting }: Props) {
    const loading = audioDramaSettings.dramaOffloadProfile;
    const context =
        Number(audioDramaSettings.dramaContextLength) || DEFAULT_AUDIO_DRAMA_SETTINGS.dramaContextLength;
    return (
        <>
            <label className={LABEL}>
                <span className="block">How Drama-3 is loaded</span>
                <SettingMenu
                    isWide
                    value={loading}
                    onChange={(next) =>
                        updateAudioDramaSetting(
                            'dramaOffloadProfile',
                            next as AudioDramaSettings['dramaOffloadProfile']
                        )
                    }
                >
                    {Object.entries(LOADING).map(([id, label]) => (
                        <option key={id} value={id}>
                            {label}
                        </option>
                    ))}
                </SettingMenu>
            </label>
            <label className={LABEL}>
                <span className="block">Sound is decoded on</span>
                <SettingMenu
                    isWide
                    value={audioDramaSettings.dramaCodecBackend}
                    onChange={(next) =>
                        updateAudioDramaSetting(
                            'dramaCodecBackend',
                            next as AudioDramaSettings['dramaCodecBackend']
                        )
                    }
                >
                    {Object.entries(DECODER).map(([id, label]) => (
                        <option key={id} value={id}>
                            {label}
                        </option>
                    ))}
                </SettingMenu>
            </label>
            <label className={LABEL}>
                <span className="block">Context, in tokens</span>
                <SettingMenu
                    isWide
                    value={context}
                    onChange={(next) => updateAudioDramaSetting('dramaContextLength', Number(next))}
                >
                    {[...new Set([...CONTEXT_TOKENS, context])]
                        .sort((a, b) => a - b)
                        .map((tokens) => (
                            <option key={tokens} value={tokens}>
                                {tokens.toLocaleString('en-US')}
                            </option>
                        ))}
                </SettingMenu>
            </label>
            {NUMBERS.filter((n) => !n.loading || n.loading === loading || loading === 'custom').map(
                ({ key, label, min, max }) => (
                    <label key={key} className={LABEL}>
                        <span className="block">{label}</span>
                        <NumberField
                            value={audioDramaSettings[key]}
                            onChange={(next) => updateAudioDramaSetting(key, Math.round(next))}
                            onClear={() => updateAudioDramaSetting(key, null)}
                            placeholder="Automatic"
                            min={min}
                            max={max}
                            step={1}
                        />
                    </label>
                )
            )}
        </>
    );
}

export function SettingsAudioCpp(props: Props) {
    const { audioDramaSettings, updateAudioDramaSetting } = props;
    const tier = tierOf(audioDramaSettings.backend);
    return (
        <SettingGroup>
            <FoldRow heading="Audio.cpp setup">
                <div className="pb-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {TEXTS.filter(({ from }) => tier >= from).map(({ key, label }) => (
                        <label key={key} className={LABEL}>
                            <span className="block">{label}</span>
                            <TextField
                                value={String(audioDramaSettings[key] || '')}
                                fallback={DEFAULT_AUDIO_DRAMA_SETTINGS[key]}
                                onChange={(next) => updateAudioDramaSetting(key, next)}
                            />
                        </label>
                    ))}
                    {tier >= FIRST_DRAMA_TIER && <DramaFields {...props} />}
                </div>
            </FoldRow>
        </SettingGroup>
    );
}
