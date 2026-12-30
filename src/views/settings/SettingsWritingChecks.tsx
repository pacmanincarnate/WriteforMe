/**
 * @module views/settings/SettingsWritingChecks
 * The checks that read what was written, all on the Off / Flag / Auto-fix scale (see
 * `docs/CHECK_MODES.md`), and the real names the planner is offered. A line under each says what
 * the chosen state does; Off needs none.
 */

import { ChoiceBar, SettingGroup, SettingRow, Switch } from '@/components';
import { VIEW_LABELS, WRITING_SETTING_TITLES } from '@/config';
import {
    CHECK_MODE_CHOICES,
    nameAuditMode,
    nameAuditSwitches,
    reviewMode,
    reviewSwitches,
    type CheckMode
} from '@/domain/checks/checkMode';
import { DEFAULT_SLOP_CONFIG } from '@/domain/slop';
import { useFeatureOptionsStore, type FeatureOptions } from '@/stores';
import type { SlopConfig } from '@/types';
import type { SettingsPipelineTabProps } from './settingsTypes';

type HelpByMode = Record<Exclude<CheckMode, 'off'>, string>;
type CheckOption = {
    [K in keyof FeatureOptions]: FeatureOptions[K] extends CheckMode ? K : never;
}[keyof FeatureOptions];

const LOG = VIEW_LABELS.logs;
const REAL_NAMES = 'Real names for the time and place';

const REVIEW_HELP: HelpByMode = {
    flag: `Reads every step. What it finds goes to the ${LOG}, and the draft stays as written.`,
    fix: 'Reads every step and has what it finds put right. Adds calls to every step.'
};

const NAMES_HELP: HelpByMode = {
    flag: `Names that AI models overuse are noted in the ${LOG} and kept.`,
    fix: 'Names that AI models overuse are replaced before the text is written.'
};

const SCENE_CHECKS: ReadonlyArray<{ key: CheckOption; title: string; help: HelpByMode }> = [
    {
        key: 'secretLeakCheck',
        title: WRITING_SETTING_TITLES.secrets,
        help: {
            flag: `Noted in the ${LOG} and on the scene. Adds a call per scene while a secret is still hidden, and one more to make sure of a find.`,
            fix: 'Rewritten out of the scene. Adds a call per scene while a secret is still hidden, and more when one is told.'
        }
    },
    {
        key: 'deadCharacterCheck',
        title: WRITING_SETTING_TITLES.deadCharacters,
        help: {
            flag: `A scene that names someone dead is noted in the ${LOG}.`,
            fix: 'A sentence that has a dead character alive is rewritten. Adds a call only when a scene names one.'
        }
    },
    {
        key: 'phraseHabitWatch',
        title: 'Repeated phrases',
        help: {
            flag: `Wording used in three or more recent scenes is noted in the ${LOG}.`,
            fix: 'The writer is told not to reuse wording from three or more recent scenes.'
        }
    }
];

interface CheckRowProps {
    title: string;
    help: HelpByMode;
    mode: CheckMode;
    onChange: (mode: CheckMode) => void;
}

function CheckRow({ title, help, mode, onChange }: CheckRowProps) {
    return (
        <SettingRow title={title} help={mode === 'off' ? undefined : help[mode]}>
            <ChoiceBar size="sm" name={title} value={mode} options={CHECK_MODE_CHOICES} onChange={onChange} />
        </SettingRow>
    );
}

type SettingsWritingChecksProps = Pick<
    SettingsPipelineTabProps,
    'enableReview' | 'setEnableReview' | 'slopConfig' | 'setSlopConfig'
>;

export function SettingsWritingChecks(props: SettingsWritingChecksProps) {
    const { enableReview, setEnableReview, slopConfig, setSlopConfig } = props;
    const options = useFeatureOptionsStore((state) => state.options);
    const setOption = useFeatureOptionsStore((state) => state.setOption);
    const namesMode = nameAuditMode(slopConfig);
    const changeNames = (part: Partial<SlopConfig>) =>
        setSlopConfig((prev) => ({ ...(prev || DEFAULT_SLOP_CONFIG), ...part }));
    return (
        <SettingGroup>
            <CheckRow
                title="Reviewer"
                help={REVIEW_HELP}
                mode={reviewMode(enableReview, options.reviewFlagOnly)}
                onChange={(mode) => {
                    const next = reviewSwitches(mode);
                    setEnableReview(next.enableReview);
                    setOption('reviewFlagOnly', next.reviewFlagOnly);
                }}
            />
            {SCENE_CHECKS.map(({ key, title, help }) => (
                <CheckRow
                    key={key}
                    title={title}
                    help={help}
                    mode={options[key]}
                    onChange={(mode) => setOption(key, mode)}
                />
            ))}
            <CheckRow
                title={WRITING_SETTING_TITLES.stockNames}
                help={NAMES_HELP}
                mode={namesMode}
                onChange={(mode) => changeNames(nameAuditSwitches(mode))}
            />
            <SettingRow
                title={REAL_NAMES}
                help={`The planner is offered some that fit the story.${namesMode === 'off' ? '' : ' Made-up names count as stock names.'}`}
            >
                <Switch
                    checked={slopConfig?.enableNameBank !== false}
                    onChange={(isOn) => changeNames({ enableNameBank: isOn })}
                    name={REAL_NAMES}
                />
            </SettingRow>
        </SettingGroup>
    );
}
