/**
 * @module views/settings/SettingsStepModel
 * A model of its own for one kind of step. The row is a menu that says "Same as AI service" until a
 * service is picked; then the service's key and the model stand under it.
 */

import { PROVIDER_TABS, ProviderSelect, SettingRow } from '@/components';
import { getDefaultModelForProvider, getKoboldLoadedModelName } from '@/services/llm';
import { SettingsModelPicker, type ModelSearchState } from './SettingsModelPicker';
import { SettingsServiceAccess } from './SettingsServiceAccess';
import type { SettingsModelsTabProps } from './settingsTypes';

const SAME = { id: '', label: 'Same as AI service' };

export interface SettingsStepModelProps {
    settings: SettingsModelsTabProps;
    title: string;
    help?: string;
    /** The step's own service, or '' for the main one. */
    service: string;
    setService: (service: string) => void;
    model: string;
    setModel: (model: string) => void;
    /** What does not work while its service has no key. */
    whenNoKey: string;
    /** No row above this one asks for what the service needs. */
    asksForAccess: boolean;
    search: ModelSearchState;
}

export function SettingsStepModel(row: SettingsStepModelProps) {
    const { settings, title, model, setModel } = row;
    // A model with no service of its own runs on the main service.
    const service = row.service || (model ? settings.devProvider : '');

    const pickService = (id: string) => {
        if (id === service) return;
        row.setService(id);
        // The model of another service means nothing to this one.
        setModel(
            id === 'koboldcpp'
                ? settings.koboldLoadedModel ||
                      getKoboldLoadedModelName() ||
                      settings.koboldModel ||
                      'koboldcpp'
                : ''
        );
    };

    return (
        <SettingRow
            title={title}
            help={row.help}
            below={
                service && (
                    <div className="space-y-4">
                        {row.asksForAccess && (
                            <SettingsServiceAccess
                                {...settings}
                                service={service}
                                whenEmpty={row.whenNoKey}
                            />
                        )}
                        <SettingsModelPicker
                            settings={settings}
                            service={service}
                            name={title}
                            isNested
                            model={model}
                            modelWhenEmpty={getDefaultModelForProvider(service, settings)}
                            onSelect={setModel}
                            search={row.search}
                        />
                    </div>
                )
            }
        >
            <ProviderSelect
                name={title}
                value={service}
                options={[SAME, ...PROVIDER_TABS]}
                onChange={pickService}
            />
        </SettingRow>
    );
}
