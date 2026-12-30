/**
 * @module components/common/ServiceKeyField
 * The API key of one cloud service, checked with that service as soon as it is entered, so a wrong
 * key shows here and not in the middle of a story.
 */

import React, { useId, useImperativeHandle, useRef } from 'react';
import { ArrowUpRight, Check } from '@/components/icons';
import { CLOUD_API_URLS } from '@/config';
import { useKeyState } from '@/hooks/useKeyState';
import { keyProblem, type KeyedService } from '@/services/llm';
import { isLocalStorageVaultAvailable } from '@/services/storage';
import { PROVIDER_NAMES } from '@/types';

const KEY_FIELDS: Record<KeyedService, { page: string; looksLike: string }> = {
    gemini: { page: CLOUD_API_URLS.geminiApiKeysPage, looksLike: 'AIzaSy...' },
    openrouter: { page: CLOUD_API_URLS.openRouterKeysPage, looksLike: 'sk-or-...' },
    nanogpt: { page: CLOUD_API_URLS.nanoGptKeysPage, looksLike: 'sk-nano-...' },
    anthropic: { page: CLOUD_API_URLS.anthropicKeysPage, looksLike: 'sk-ant-...' }
};

export interface ServiceKeyFieldProps {
    service: KeyedService;
    value: string;
    onChange: (key: string) => void;
    /** What is wrong with an empty field, e.g. after a start without a key. */
    whenEmpty?: string;
    /** What does not work while the field is empty. Said without alarm. */
    noteWhenEmpty?: string;
    /** Says where the key is kept. For the screen where a key is first given. */
    saysWhereKept?: boolean;
    inputRef?: React.Ref<HTMLInputElement>;
}

// On a phone the links take a finger's height without moving the rows around them.
const LINK = 'max-md:py-3.5 max-md:-my-3.5 font-semibold text-gold-ink hover:underline';

export function ServiceKeyField({
    service,
    value,
    onChange,
    whenEmpty = '',
    noteWhenEmpty = '',
    saysWhereKept = false,
    inputRef
}: ServiceKeyFieldProps) {
    const id = useId();
    const input = useRef<HTMLInputElement>(null);
    useImperativeHandle(inputRef, () => input.current as HTMLInputElement, []);
    const { state, askAgain } = useKeyState(service, value);
    const name = PROVIDER_NAMES[service];
    const { page, looksLike } = KEY_FIELDS[service];
    const problem = state === 'empty' ? whenEmpty : state === 'checking' ? '' : keyProblem(service, state);
    const isKept = saysWhereKept && !problem;
    const note = !problem && state === 'empty' ? noteWhenEmpty : '';
    // No answer says nothing about the key, so the field is not marked as wrong.
    const isWrong = Boolean(problem) && state !== 'unreachable';

    return (
        <div className="space-y-1.5 text-left">
            <div className="flex items-center justify-between gap-3 text-xs">
                <label htmlFor={id} className="font-bold text-ink-700">
                    {name} API key
                </label>
                <span role="status" className="text-ink-500">
                    {state === 'checking' && 'Checking…'}
                    {state === 'accepted' && (
                        <span className="flex items-center gap-1 font-semibold text-sage-800">
                            <Check size={13} aria-hidden="true" /> Connected
                        </span>
                    )}
                </span>
                {(state === 'empty' || state === 'rejected') && (
                    <a
                        href={page}
                        target="_blank"
                        rel="noreferrer"
                        className={`ml-auto flex items-center gap-1 ${LINK}`}
                    >
                        Get a key <ArrowUpRight size={13} aria-hidden="true" />
                    </a>
                )}
            </div>
            <input
                id={id}
                ref={input}
                type="password"
                autoComplete="off"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                aria-invalid={isWrong}
                aria-describedby={problem ? `${id}-problem` : note ? `${id}-note` : undefined}
                className={`w-full min-h-11 md:min-h-[2.25rem] bg-surface border rounded-lg px-3 text-xs max-md:text-base text-ink-800 focus:ring-1 outline-none transition-colors font-mono ${
                    isWrong
                        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-400/40'
                        : 'border-edge-strong focus:border-gold focus:ring-gold/30'
                }`}
                placeholder={looksLike}
            />
            {problem && (
                <p
                    id={`${id}-problem`}
                    role="alert"
                    className="flex items-center gap-2 text-xs text-blush-700"
                >
                    {problem}
                    {state === 'unreachable' && (
                        <button
                            type="button"
                            onClick={() => {
                                // The button goes away while the service is asked.
                                input.current?.focus();
                                askAgain();
                            }}
                            className={`${LINK} cursor-pointer`}
                        >
                            Try again
                        </button>
                    )}
                </p>
            )}
            {note && (
                <p id={`${id}-note`} className="text-xs text-ink-700">
                    {note}
                </p>
            )}
            {isKept && !note && (
                <p className="text-xs text-ink-500">
                    {isLocalStorageVaultAvailable()
                        ? 'Kept in the app’s data folder'
                        : 'Kept in this browser'}
                </p>
            )}
        </div>
    );
}
