/**
 * @module views/settings/SettingsServiceAccess
 * What one AI service needs before it answers: a key for a cloud service, an address for one that
 * runs on this computer. It stands under the first row that picks the service, so a key is asked
 * for where it is needed.
 */

import { ServiceKeyField, SettingMenu } from '@/components';
import { DEFAULT_SERVICE_URLS, DEFAULT_TOKEN_LIMITS } from '@/config';
import { serviceKeys } from '@/hooks';
import { isKeyedService } from '@/services/llm';
import { CLI_BRIDGE_DEFAULT_URLS } from '@/types';
import { SettingsLocalServiceBox } from './SettingsLocalServiceBox';
import type { SettingsModelsTabProps } from './settingsTypes';

const CODE = 'text-ink-700 font-semibold font-mono';
const LONGEST_ANSWERS = [32768, 65536, 98304, 131072];

type LocalStatus = SettingsModelsTabProps['codexStatus'];

/** A browser tells of a server that is not there in words like "Failed to fetch". */
const problemOf = ({ error }: LocalStatus): string =>
    !error
        ? 'Checking…'
        : /failed to fetch|networkerror|load failed/i.test(error)
          ? 'Nothing answers at this address'
          : error;

/** "Online" and the model, or what is wrong. */
const answerOf = (status: LocalStatus): string =>
    status.online ? ['Online', status.model].filter(Boolean).join(', ') : problemOf(status);

export interface SettingsServiceAccessProps extends SettingsModelsTabProps {
    service: string;
    /** For a service that no step uses: just the field, without asking it whether it answers. */
    isIdle?: boolean;
    saysWhereKept?: boolean;
    /** What does not work while a cloud service has no key. */
    whenEmpty?: string;
}

export function SettingsServiceAccess({
    service,
    isIdle = false,
    saysWhereKept = false,
    whenEmpty = '',
    ...props
}: SettingsServiceAccessProps) {
    if (isKeyedService(service)) {
        // The search by meaning gets no answer in words, so it has no longest one.
        const isWriting = [props.devProvider, props.proseProvider, props.reviewProvider].includes(service);
        const key = serviceKeys(props)[service];
        return (
            <div className="space-y-4">
                <ServiceKeyField
                    key={service}
                    service={service}
                    value={key.value}
                    onChange={key.set}
                    saysWhereKept={saysWhereKept}
                    noteWhenEmpty={whenEmpty}
                />
                {service === 'openrouter' && isWriting && (
                    <label className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-ink-700">
                        Longest answer
                        <SettingMenu
                            value={props.openRouterMaxTokens || DEFAULT_TOKEN_LIMITS.openRouterMaxTokens}
                            onChange={(tokens) => props.setOpenRouterMaxTokens(parseInt(tokens, 10))}
                        >
                            {LONGEST_ANSWERS.map((tokens) => (
                                <option key={tokens} value={tokens}>
                                    {tokens.toLocaleString()} tokens
                                </option>
                            ))}
                        </SettingMenu>
                    </label>
                )}
            </div>
        );
    }

    if (service === 'koboldcpp') {
        return (
            <SettingsLocalServiceBox
                label="KoboldCPP address"
                url={props.koboldUrl}
                setUrl={props.setKoboldUrl}
                defaultUrl={DEFAULT_SERVICE_URLS.koboldcpp}
            >
                {!isIdle && 'KoboldCPP must be running on this computer.'}
            </SettingsLocalServiceBox>
        );
    }

    if (service === 'basalt') {
        return (
            <SettingsLocalServiceBox
                label="Basalt address"
                url={props.basaltUrl}
                setUrl={props.setBasaltUrl}
                defaultUrl={DEFAULT_SERVICE_URLS.basalt}
                status={isIdle ? undefined : answerOf(props.basaltStatus)}
                onRefresh={isIdle ? undefined : props.refreshBasaltModels}
            >
                {!isIdle &&
                    'Any local server that speaks the OpenAI format works: Basalt, Ollama, LM Studio, llama.cpp.'}
            </SettingsLocalServiceBox>
        );
    }

    if (service === 'codex') {
        const { codexEmbeddingStatus } = props;
        const embeddings =
            codexEmbeddingStatus?.available === true
                ? `. Local embeddings ready (${(codexEmbeddingStatus.model || 'Xenova/bge-small-en-v1.5').split('/').pop()})`
                : codexEmbeddingStatus?.available === false
                  ? '. Local embeddings need npm install first'
                  : '';
        return (
            <SettingsLocalServiceBox
                label="Codex bridge address"
                url={props.codexUrl}
                setUrl={props.setCodexUrl}
                defaultUrl={CLI_BRIDGE_DEFAULT_URLS.codex}
                status={isIdle ? undefined : answerOf(props.codexStatus) + embeddings}
                onRefresh={isIdle ? undefined : props.refreshCodexModels}
            >
                {!isIdle && (
                    <>
                        Run <code className={CODE}>npm run codex-bridge</code> in the project folder first.
                        Uses your Codex login.
                    </>
                )}
            </SettingsLocalServiceBox>
        );
    }

    if (service === 'claude') {
        const { claudeStatus } = props;
        return (
            <SettingsLocalServiceBox
                label="Claude Code bridge address"
                url={props.claudeUrl}
                setUrl={props.setClaudeUrl}
                defaultUrl={CLI_BRIDGE_DEFAULT_URLS.claude}
                status={
                    isIdle ? undefined : claudeStatus.online ? 'Online, signed in' : problemOf(claudeStatus)
                }
                onRefresh={isIdle ? undefined : props.refreshClaudeModels}
            >
                {!isIdle && (
                    <>
                        Run <code className={CODE}>npm run claude-bridge</code> in the project folder first.
                        Usage counts against your Claude plan.
                    </>
                )}
            </SettingsLocalServiceBox>
        );
    }

    return null;
}
