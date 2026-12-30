/**
 * @module domain/editorial/aestheticConstitution
 * Stage 1A Aesthetic Constitution compiler including .novelignore intentional overrides.
 */

import { normalizeIntentionalOverrides } from '@/domain/story';
import { escapeHarnessXml, type EditorialStoryInput } from './xmlNormalization';
import type { AestheticConstitution } from './nlpTelemetryTypes';

/** Compiles the manuscript `<AestheticConstitution>` contract including `.novelignore` overrides. */
export function compileAestheticConstitution(
    story: EditorialStoryInput | null | undefined,
    customOverrides: unknown = null
): AestheticConstitution {
    const genreStr = story?.style?.genre || 'Literary Fiction';
    const moodStr = story?.style?.mood || 'Atmospheric, grounded, emotionally resonant';
    const guideStr =
        story?.style?.writing_guide ||
        'Prioritize subtext, concrete sensory grounding, and rhythmic sentence variation.';
    const personaStr = story?.synthesized_authorial_persona || 'Master Prose Stylist';
    const pacingRules =
        story?.genre_pacing_and_dialogue_rules ||
        'Balance kinetic momentum with earned psychological interiority.';
    const antiPatterns =
        story?.strict_anti_patterns ||
        'Never state subtext on the nose; avoid melodramatic somatic clichés and repetitive sentence openings.';
    const authorNote = story?.author_note || '';

    const isFirstPerson = /\bfirst[-\s]person\b/i.test(guideStr + ' ' + personaStr);
    const isOmniscient = /\bomniscient\b/i.test(guideStr + ' ' + personaStr);
    const povType = isFirstPerson
        ? 'FIRST_PERSON_DEEP'
        : isOmniscient
          ? 'OMNISCIENT'
          : 'THIRD_PERSON_LIMITED_DEEP';

    const existingOverrides = normalizeIntentionalOverrides(
        customOverrides ??
            story?.editorial_harness?.customConstitutionOverrides ??
            story?.editorial_harness?.constitution?.intentionalOverrides ??
            story?.editorial_harness?.novelignore
    ) as Array<Record<string, unknown>>;

    const moodOrSubgenre = (m: string): string =>
        String(m || '')
            .split(/[,\n]/)[0]
            ?.trim() || 'Dramatic';

    const constitutionObj = {
        version: '1.0',
        genreAndSubgenre: {
            primary: genreStr.split(/[,\n]/)[0]?.trim() || 'Fiction',
            secondary: moodOrSubgenre(moodStr),
            audienceExpectationTier:
                story?.book_type === 'epic' || story?.book_type === 'full_length'
                    ? 'LITERARY'
                    : 'UPMARKET'
        },
        narrativePOVContract: {
            globalType: povType,
            headHopTolerance: 'ZERO',
            psychicDistanceRange: { min: 1.5, max: 3.5, targetMean: 2.1 },
            maxFilterWordsPer1k: 4.5
        },
        epistemicAndSubtextMandates: {
            subtextToExpositionRatio: 0.75,
            dramaticIronyPolicy: 'PRESERVE_ASYMMETRY',
            maxUnanchoredExpositionSentences: 4
        },
        pacingAndDiscourseTargets: {
            targetDialogueRatioRange: { min: 0.25, max: 0.58 },
            targetActionRatioRange: { min: 0.2, max: 0.45 },
            targetInteriorityRatioRange: { min: 0.12, max: 0.32 },
            targetDescriptionRatioRange: { min: 0.1, max: 0.25 }
        },
        authorialDirectives: {
            persona: personaStr,
            writingGuide: guideStr,
            pacingAndDialogueRules: pacingRules,
            strictAntiPatterns: antiPatterns,
            authorNote
        },
        intentionalOverrides: existingOverrides
    };

    const xml = `<AestheticConstitution version="1.0">
  <GenreAndSubgenre primary="${escapeHarnessXml(constitutionObj.genreAndSubgenre.primary)}" secondary="${escapeHarnessXml(constitutionObj.genreAndSubgenre.secondary)}" audience_expectation_tier="${constitutionObj.genreAndSubgenre.audienceExpectationTier}" />
  <NarrativePOVContract>
    <GlobalType>${constitutionObj.narrativePOVContract.globalType}</GlobalType>
    <HeadHopTolerance>ZERO</HeadHopTolerance>
    <PsychicDistanceRange min="1.5" max="3.5" target_mean="2.1" />
    <MaxFilterWordsPer1k>4.5</MaxFilterWordsPer1k>
  </NarrativePOVContract>
  <EpistemicAndSubtextMandates>
    <SubtextToExpositionRatio>0.75</SubtextToExpositionRatio>
    <DramaticIronyPolicy>PRESERVE_ASYMMETRY</DramaticIronyPolicy>
    <MaxUnanchoredExpositionSentences>4</MaxUnanchoredExpositionSentences>
  </EpistemicAndSubtextMandates>
  <PacingAndDiscourseTargets>
    <TargetDialogueRatioRange min="0.25" max="0.58" />
    <TargetActionRatioRange min="0.20" max="0.45" />
    <TargetInteriorityRatioRange min="0.12" max="0.32" />
    <TargetDescriptionRatioRange min="0.10" max="0.25" />
  </PacingAndDiscourseTargets>
  <AuthorialDirectives>
    <SynthesizedPersona><![CDATA[${personaStr}]]></SynthesizedPersona>
    <WritingGuide><![CDATA[${guideStr}]]></WritingGuide>
    <GenrePacingRules><![CDATA[${pacingRules}]]></GenrePacingRules>
    <StrictAntiPatterns><![CDATA[${antiPatterns}]]></StrictAntiPatterns>
    ${authorNote ? `<GlobalAuthorNote><![CDATA[${authorNote}]]></GlobalAuthorNote>` : ''}
  </AuthorialDirectives>
  <IntentionalOverrides>
${existingOverrides.map((ov) => `    <IgnoreRule scope="${escapeHarnessXml(ov.scope || 'GLOBAL')}" rule_type="${escapeHarnessXml(ov.rule_type || 'STYLE_OVERRIDE')}"${ov.pattern ? ` pattern="${escapeHarnessXml(ov.pattern)}"` : ''} reason="${escapeHarnessXml(ov.reason || 'Authorial intent')}" />`).join('\n')}
  </IntentionalOverrides>
</AestheticConstitution>`;

    return { ...constitutionObj, xml };
}
