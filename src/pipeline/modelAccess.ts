/**
 * @module pipeline/modelAccess
 * Whether the models a story needs can be called: a service that needs a key and has none, and
 * the errors that only the author can fix in Settings (a rejected key, an empty account, a model
 * that is gone).
 */

import { getEffectiveModelConfig } from '@/services/llm';
import { useSettingsStore } from '@/stores';
import { PROVIDER_NAMES, type ProviderId } from '@/types';
import { extractErrorMessage } from './context';

/** The services the story's steps would call without a key, the main one first. */
export function servicesMissingKey(): ProviderId[] {
    const settings = useSettingsStore.getState();
    const models = settings.getModelSettingsSnapshot();
    const keys: Partial<Record<ProviderId, string>> = {
        gemini: settings.apiKey || '',
        openrouter: settings.openRouterKey || '',
        nanogpt: settings.nanoGptKey || '',
        anthropic: settings.anthropicKey || ''
    };
    const roles = settings.enableReview ? (['dev', 'prose', 'review'] as const) : (['dev', 'prose'] as const);
    const used = new Set(roles.map((role) => getEffectiveModelConfig(role, models).provider as ProviderId));
    return [...used].filter((provider) => keys[provider] !== undefined && !keys[provider]?.trim());
}

/** The name of the first service in the way, or '' when every step can run. */
export function serviceMissingKey(): string {
    const [first] = servicesMissingKey();
    return first ? PROVIDER_NAMES[first] : '';
}

/** A rejected or missing key, an empty account, or a model that the service does not have. */
const FIXED_IN_SETTINGS =
    /\b40[124]\b|authorization failed|api key is missing|insufficient credits|out of credits|credit balance is too low|model not found/i;

/** Whether a call failed for a reason that only Settings can fix. */
export const isAccessProblem = (error: unknown): boolean => FIXED_IN_SETTINGS.test(extractErrorMessage(error));
