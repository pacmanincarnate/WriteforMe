/**
 * @module views/settings/SettingsWritingSteps
 * What is done before and after the text of a scene, and how the outline is planned.
 */

import { ChoiceBar, SettingGroup, SettingRow, Switch } from '@/components';
import { WRITING_SETTING_TITLES } from '@/config';
import { CHARACTER_LINES_CHOICES } from '@/domain/cast';
import { useFeatureOptionsStore } from '@/stores';
import type { SettingsPipelineTabProps } from './settingsTypes';

const { secondPass: SECOND_PASS, ownLines: OWN_LINES, bookends: BOOKENDS } = WRITING_SETTING_TITLES;

type SettingsWritingStepsProps = Pick<SettingsPipelineTabProps, 'enableStylePolish' | 'setEnableStylePolish'>;

export function SettingsWritingSteps(props: SettingsWritingStepsProps) {
    const { enableStylePolish, setEnableStylePolish } = props;
    const options = useFeatureOptionsStore((state) => state.options);
    const setOption = useFeatureOptionsStore((state) => state.setOption);
    return (
        <SettingGroup>
            <SettingRow
                title={SECOND_PASS}
                help="Smooths the rhythm and adds sensory detail where the draft lacks them. A scene that needs it takes longer and costs more."
            >
                <Switch checked={enableStylePolish} onChange={setEnableStylePolish} name={SECOND_PASS} />
            </SettingRow>
            <SettingRow
                title={OWN_LINES}
                help="Up to four people in a scene are first asked what they want and what they would say, knowing only what they know. Adds a call for each."
            >
                <ChoiceBar
                    size="sm"
                    name={OWN_LINES}
                    value={options.characterLines}
                    options={CHARACTER_LINES_CHOICES}
                    onChange={(mode) => setOption('characterLines', mode)}
                />
            </SettingRow>
            <SettingRow
                title={BOOKENDS}
                help="An experiment. The last scene, the inciting incident and the midpoint are fixed first, and the outline is planned toward them. Adds five short calls to the next outline."
            >
                <Switch
                    checked={options.bookendsOutline}
                    onChange={(isOn) => setOption('bookendsOutline', isOn)}
                    name={BOOKENDS}
                />
            </SettingRow>
        </SettingGroup>
    );
}
