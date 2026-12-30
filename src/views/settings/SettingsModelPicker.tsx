/**
 * @module views/settings/SettingsModelPicker
 * The model of one service: a search in its list, or a menu for a command-line bridge, which
 * offers a handful.
 */

import { SettingMenu, type SearchableModelEntry, UniversalModelSearch } from '@/components';
import type { SettingsCliBridge, SettingsModelsTabProps } from './settingsTypes';

/** The search field of one picker: every picker keeps its own. */
export interface ModelSearchState {
    query: string;
    setQuery: (query: string) => void;
    isSearching: boolean;
    results: SearchableModelEntry[];
    isOpen: boolean;
    setIsOpen: (open: boolean) => void;
}

/** The two command-line bridges share one menu; this is what differs between them. */
export function cliBridgeOf(props: SettingsModelsTabProps, service: string): SettingsCliBridge | null {
    if (service === 'claude') {
        return {
            model: props.claudeModel,
            setModel: props.setClaudeModel,
            models: props.claudeModelsList,
            status: props.claudeStatus
        };
    }
    if (service === 'codex') {
        return {
            model: props.codexModel,
            setModel: props.setCodexModel,
            models: props.codexModelsList,
            status: props.codexStatus
        };
    }
    return null;
}

export interface SettingsModelPickerProps {
    settings: SettingsModelsTabProps;
    service: string;
    /** Whose model it is, for screen readers; "Model" is on screen. */
    name: string;
    /** Under the name of a step, where "Model" is a field and not a setting. */
    isNested?: boolean;
    /** The chosen model. */
    model: string;
    /** What is called while nothing is chosen. */
    modelWhenEmpty: string;
    onSelect: (model: string) => void;
    search: ModelSearchState;
}

export function SettingsModelPicker(picker: SettingsModelPickerProps) {
    const { settings, service, name, isNested = false, model, modelWhenEmpty, onSelect, search } = picker;
    const bridge = cliBridgeOf(settings, service);
    if (bridge) {
        return (
            <label
                className={`flex flex-wrap items-center justify-between gap-2 ${
                    isNested ? 'text-xs font-bold text-ink-700' : 'text-sm font-semibold text-ink-900'
                }`}
            >
                Model
                <SettingMenu name={name} value={model} onChange={onSelect}>
                    <option value="">{`Default (${modelWhenEmpty})`}</option>
                    {model && !bridge.models.some((m) => m.id === model) && (
                        <option value={model}>{model}</option>
                    )}
                    {bridge.models.map((m) => (
                        <option key={m.id} value={m.id}>
                            {String(m.display_name || m.id)}
                        </option>
                    ))}
                </SettingMenu>
            </label>
        );
    }
    return (
        <UniversalModelSearch
            label={name}
            isNested={isNested}
            apiProvider={service}
            activeModel={model || modelWhenEmpty}
            onSelectModel={onSelect}
            savedModels={settings.savedModels}
            onSaveModel={settings.saveModel}
            onDeleteModel={settings.deleteModel}
            searchQuery={search.query}
            setSearchQuery={search.setQuery}
            isSearching={search.isSearching}
            searchResults={search.results}
            isDropdownOpen={search.isOpen}
            setIsDropdownOpen={search.setIsOpen}
            koboldStatus={settings.koboldStatus}
            koboldError={settings.koboldError}
            koboldLoadedModel={settings.koboldLoadedModel}
            onRefreshCatalog={() => settings.handleCatalogRefresh(service)}
        />
    );
}
