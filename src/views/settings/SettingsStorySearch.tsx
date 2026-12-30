/**
 * @module views/settings/SettingsStorySearch
 * The service that finds facts of the story by meaning (embeddings). Without it they are found by
 * their words alone.
 */

import { ProviderSelect, SettingRow } from '@/components';
import { hasMissingCloudEmbeddingKey } from '@/domain/memory';
import { useLocalEmbeddingAvailable } from '@/hooks';
import { SettingsLocalEmbedding } from './SettingsLocalEmbedding';
import { SettingsServiceAccess } from './SettingsServiceAccess';
import { BUILT_IN_EMBEDDING_TAB, EMBEDDING_PROVIDER_TABS } from './settingsModelHelpers';
import type { SettingsModelsTabProps } from './settingsTypes';

const TITLE = 'Search the story by meaning';
const LINK = 'max-md:py-3.5 max-md:-my-3.5 font-semibold text-gold-ink hover:underline cursor-pointer';

interface SettingsStorySearchProps {
    settings: SettingsModelsTabProps;
    /** No row above this one asks for what the service needs. */
    asksForAccess: boolean;
}

export function SettingsStorySearch({ settings, asksForAccess }: SettingsStorySearchProps) {
    const { embeddingProvider: service, setEmbeddingProvider } = settings;
    const hasBuiltIn = useLocalEmbeddingAvailable();
    const isBuiltIn = hasBuiltIn && service === BUILT_IN_EMBEDDING_TAB.id;
    const isMissingKey = hasMissingCloudEmbeddingKey(service, settings);

    return (
        <SettingRow
            title={TITLE}
            help="Each scene is given the older facts that matter to it, also when they are worded differently."
            below={
                <div className="space-y-3 empty:hidden">
                    {isBuiltIn && <SettingsLocalEmbedding koboldUrl={settings.koboldUrl} />}
                    {!isBuiltIn && asksForAccess && (
                        <SettingsServiceAccess
                            {...settings}
                            service={service}
                            whenEmpty="Until it has a key, facts are found by their words alone"
                        />
                    )}
                    {isMissingKey && hasBuiltIn && (
                        <button
                            type="button"
                            onClick={() => setEmbeddingProvider(BUILT_IN_EMBEDDING_TAB.id)}
                            className={`text-xs ${LINK}`}
                        >
                            Use the built-in one, without a key
                        </button>
                    )}
                </div>
            }
        >
            <ProviderSelect
                name={TITLE}
                value={service}
                options={[...(hasBuiltIn ? [BUILT_IN_EMBEDDING_TAB] : []), ...EMBEDDING_PROVIDER_TABS]}
                onChange={setEmbeddingProvider}
            />
        </SettingRow>
    );
}
