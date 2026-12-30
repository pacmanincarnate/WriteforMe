/**
 * @module components/cards/CharacterPortraitActions
 * The ways to a portrait: have it made, bring one, or take it away.
 */

import { useRef } from 'react';
import { Loader2, Paintbrush, Trash2, Upload } from '@/components/icons';

export interface PortraitActionsProps {
    name: string;
    hasPortrait: boolean;
    isWorking?: boolean;
    onGenerate: () => void;
    onUpload: (file: File) => void;
    onRemove: () => void;
}

const BUTTON =
    'min-h-11 md:min-h-[2.25rem] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default';
const PLAIN = `${BUTTON} text-ink-800 bg-surface hover:bg-lift border border-edge-strong`;

export function PortraitActions(props: PortraitActionsProps) {
    const { name, hasPortrait, isWorking = false, onGenerate, onUpload, onRemove } = props;
    const fileRef = useRef<HTMLInputElement | null>(null);
    return (
        <div className="flex flex-wrap items-center gap-2">
            {hasPortrait && (
                <button
                    type="button"
                    disabled={isWorking}
                    onClick={onRemove}
                    aria-label={`Remove the portrait of ${name}`}
                    title="Remove"
                    className={`${BUTTON} text-blush-700 hover:bg-blush-tint`}
                >
                    <Trash2 size={14} aria-hidden="true" />
                </button>
            )}
            <button
                type="button"
                disabled={isWorking}
                onClick={onGenerate}
                aria-label={isWorking ? undefined : `Generate a portrait of ${name}`}
                className={PLAIN}
            >
                {isWorking ? (
                    <Loader2 size={14} aria-hidden="true" className="animate-spin" />
                ) : (
                    <Paintbrush size={14} aria-hidden="true" />
                )}
                {isWorking ? 'Generating…' : hasPortrait ? 'Generate another' : 'Generate'}
            </button>
            <button
                type="button"
                disabled={isWorking}
                onClick={() => fileRef.current?.click()}
                aria-label={`Upload a portrait of ${name}`}
                className={PLAIN}
            >
                <Upload size={14} aria-hidden="true" /> Upload
            </button>
            <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) onUpload(file);
                }}
            />
        </div>
    );
}
