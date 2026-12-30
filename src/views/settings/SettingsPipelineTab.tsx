/**
 * @module views/settings/SettingsPipelineTab
 * The Writing tab (`settingsTab === 'pipeline'`): what is checked and what else is done for a
 * scene, Autopilot, lenses, the slop audit, and last a bridge for developers.
 */

import React from 'react';
import { SettingsAutopilotLimits } from './SettingsAutopilotLimits';
import { SettingsLenses } from './SettingsLenses';
import { SettingsPipelineMcpBridge } from './SettingsPipelineMcpBridge';
import { SettingsSlopAudit } from './SettingsSlopAudit';
import { SettingsWritingChecks } from './SettingsWritingChecks';
import { SettingsWritingSteps } from './SettingsWritingSteps';
import type { SettingsPipelineTabProps } from './settingsTypes';

export const SettingsPipelineTab: React.FC<SettingsPipelineTabProps> = (props) => (
    <div className="space-y-8 animate-fade-in">
        <SettingsWritingChecks {...props} />
        <SettingsWritingSteps {...props} />
        <SettingsAutopilotLimits {...props} />
        <SettingsLenses {...props} />
        <SettingsSlopAudit {...props} />
        <SettingsPipelineMcpBridge {...props} />
    </div>
);
