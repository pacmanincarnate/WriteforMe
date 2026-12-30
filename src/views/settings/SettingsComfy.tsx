/**
 * @module views/settings/SettingsComfy
 * What ComfyUI needs to make a picture: its address, the files of the workflow and the numbers.
 */

import { NumberField, SettingMenu, SettingRow } from '@/components';
import { DEFAULT_SERVICE_URLS } from '@/config';
import { ComfyConnection } from './ComfyConnection';
import type { SettingsPicturesTabProps } from './settingsTypes';

const FIELD =
    'w-full min-h-11 md:min-h-[2.25rem] bg-surface border border-edge-strong rounded-lg px-3 text-xs max-md:text-base font-normal text-ink-900 focus:border-gold outline-none';
const LABEL = 'min-w-0 space-y-1 text-[0.8125rem] font-medium text-ink-700';

export function SettingsComfy(props: SettingsPicturesTabProps) {
    const files = [
        { id: 'unet', label: 'Diffusion model', value: props.comfyUnet, set: props.setComfyUnet },
        { id: 'clip', label: 'Text encoder', value: props.comfyClip, set: props.setComfyClip },
        { id: 'vae', label: 'VAE', value: props.comfyVae, set: props.setComfyVae },
        { id: 'lora', label: 'LoRA', value: props.comfyLora, set: props.setComfyLora },
        { id: 'sampler', label: 'Sampler', value: props.comfySampler, set: props.setComfySampler },
        { id: 'scheduler', label: 'Scheduler', value: props.comfyScheduler, set: props.setComfyScheduler }
    ] as const;
    const numbers = [
        ...(props.comfyLora
            ? [
                  {
                      label: 'LoRA strength',
                      value: props.comfyLoraStrength,
                      set: props.setComfyLoraStrength,
                      step: 0.1
                  }
              ]
            : []),
        { label: 'Steps', value: props.comfySteps, set: props.setComfySteps, min: 1, step: 1 },
        { label: 'CFG', value: props.comfyCfg, set: props.setComfyCfg, min: 0, step: 0.1 },
        {
            label: 'Longest wait, in seconds',
            value: props.comfyTimeoutSec,
            set: props.setComfyTimeoutSec,
            min: 1,
            step: 1
        }
    ];
    return (
        <>
            <SettingRow
                title="Address"
                below={
                    <div className="space-y-3">
                        <input
                            type="text"
                            aria-label="ComfyUI address"
                            value={props.comfyUrl}
                            onChange={(e) => {
                                props.comfyRefreshId.current++;
                                props.setComfyUrl(e.target.value);
                            }}
                            placeholder={DEFAULT_SERVICE_URLS.comfyui}
                            className={`${FIELD} font-mono`}
                        />
                        <ComfyConnection
                            comfyUrl={props.comfyUrl}
                            comfyStatus={props.comfyStatus}
                            refreshComfyInfo={props.refreshComfyInfo}
                        />
                    </div>
                }
            />
            <div className="py-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {files.map(({ id, label, value, set }) => {
                    const options = props.comfyOptions[id];
                    return (
                        <label key={id} className={LABEL}>
                            <span className="block">{label}</span>
                            <SettingMenu isWide value={value} onChange={set}>
                                <option value="">{id === 'lora' ? 'None' : 'Not chosen'}</option>
                                {value && !options.includes(value) && <option value={value}>{value}</option>}
                                {options.map((option) => (
                                    <option key={option} value={option}>
                                        {option}
                                    </option>
                                ))}
                            </SettingMenu>
                        </label>
                    );
                })}
                {numbers.map(({ label, value, set, min, step }) => (
                    <label key={label} className={LABEL}>
                        <span className="block">{label}</span>
                        <NumberField value={value} onChange={set} min={min} step={step} />
                    </label>
                ))}
            </div>
        </>
    );
}
