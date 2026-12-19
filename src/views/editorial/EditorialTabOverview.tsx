/**
 * @module views/editorial/EditorialTabOverview
 * Phase 1 tab: AuthorVoiceDNA card and the compiled aesthetic constitution with .novelignore rule management.
 */

import { Fingerprint, Plus, ShieldCheck, Trash2 } from '@/components';
import { compileAestheticConstitution } from '@/domain/editorial';
import { normalizeIntentionalOverrides } from '@/domain/story';
import type { EditorialStory, EditorialViewProps } from './editorialTypes';

type EditorialTabOverviewProps = Pick<
    EditorialViewProps,
    | 'story'
    | 'novelIgnoreDraftRule'
    | 'setNovelIgnoreDraftRule'
    | 'handleAddNovelIgnoreRule'
    | 'handleRemoveNovelIgnoreRule'
> & {
    harness: NonNullable<EditorialStory['editorial_harness']>;
    voiceDna: NonNullable<EditorialStory['editorial_harness']>['voiceDna'] | null;
};

export function EditorialTabOverview({
    story,
    novelIgnoreDraftRule,
    setNovelIgnoreDraftRule,
    handleAddNovelIgnoreRule,
    handleRemoveNovelIgnoreRule,
    harness,
    voiceDna,
}: EditorialTabOverviewProps) {
    const customOverrides = normalizeIntentionalOverrides(
        harness.customConstitutionOverrides ||
            harness.constitution?.intentionalOverrides ||
            harness.novelignore
    );
    const constStoryArg = story as unknown as Parameters<typeof compileAestheticConstitution>[0];
    const rawConstitution =
        harness.constitution || compileAestheticConstitution(constStoryArg, customOverrides);
    const constitution = (rawConstitution
        ? {
              ...rawConstitution,
              intentionalOverrides: normalizeIntentionalOverrides(
                  rawConstitution.intentionalOverrides
              )
          }
        : compileAestheticConstitution(constStoryArg, customOverrides)) as NonNullable<
        NonNullable<EditorialStory['editorial_harness']>['constitution']
    >;

    const activeOverrides = normalizeIntentionalOverrides(constitution?.intentionalOverrides) as Array<{
        rule_type?: string;
        pattern?: string;
        phrase?: string;
        reason?: string;
    }>;

    return (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* AuthorVoiceDNA Card */}
                    <div className="bg-surface p-6 rounded-2xl border border-edge shadow-sm space-y-4">
                        <div className="flex items-center justify-between border-b border-edge-soft pb-3">
                            <div>
                                <h3 className="text-base font-bold font-serif text-ink-900 flex items-center gap-2">
                                    <Fingerprint size={18} className="text-gold-ink" />{' '}
                                    &lt;AuthorVoiceDNA&gt; Profile
                                </h3>
                                <p className="text-xs text-ink-500">
                                    Extracted stylistic baseline and gold-standard exemplars locking
                                    all surgical editors.
                                </p>
                            </div>
                            <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-gold-tint border border-gold-edge text-gold-ink font-bold">
                                Phase 1B
                            </span>
                        </div>

                        {!voiceDna ? (
                            <div className="p-8 text-center text-xs text-ink-400 italic bg-inset rounded-xl border border-edge-soft">
                                Click &quot;Run Full Review &amp; 3-Wave Revision&quot; or
                                &quot;Diagnostic Review Only&quot; above to extract the
                                manuscript&apos;s &lt;AuthorVoiceDNA&gt;.
                            </div>
                        ) : (
                            <div className="space-y-4">
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                                    <div className="bg-inset p-3 rounded-xl border border-edge-soft">
                                        <span className="text-[0.625rem] font-mono uppercase text-ink-500 block">
                                            Sentence Mean / SD
                                        </span>
                                        <span className="font-bold font-mono text-ink-900">
                                            {voiceDna.syntacticCadence?.meanWords}w ±{' '}
                                            {voiceDna.syntacticCadence?.stdDevWords}w
                                        </span>
                                    </div>
                                    <div className="bg-inset p-3 rounded-xl border border-edge-soft">
                                        <span className="text-[0.625rem] font-mono uppercase text-ink-500 block">
                                            Rhythm CV Baseline
                                        </span>
                                        <span className="font-bold font-mono text-ink-900">
                                            {voiceDna.syntacticCadence?.coeffOfVariation} (Min
                                            0.22)
                                        </span>
                                    </div>
                                    <div className="bg-inset p-3 rounded-xl border border-edge-soft">
                                        <span className="text-[0.625rem] font-mono uppercase text-ink-500 block">
                                            Psychic Distance
                                        </span>
                                        <span className="font-bold font-mono text-ink-900">
                                            {voiceDna.perceptualProfile?.baselinePsychicDistance} /
                                            5.0
                                        </span>
                                    </div>
                                    <div className="bg-inset p-3 rounded-xl border border-edge-soft">
                                        <span className="text-[0.625rem] font-mono uppercase text-ink-500 block">
                                            Hypotaxis Ratio
                                        </span>
                                        <span className="font-bold font-mono text-ink-900">
                                            {voiceDna.syntacticCadence?.hypotaxisRatio}
                                        </span>
                                    </div>
                                    <div className="bg-inset p-3 rounded-xl border border-edge-soft">
                                        <span className="text-[0.625rem] font-mono uppercase text-ink-500 block">
                                            Filter Words / 1k
                                        </span>
                                        <span className="font-bold font-mono text-ink-900">
                                            {voiceDna.perceptualProfile?.filterVerbRate}
                                        </span>
                                    </div>
                                    <div className="bg-inset p-3 rounded-xl border border-edge-soft">
                                        <span className="text-[0.625rem] font-mono uppercase text-ink-500 block">
                                            Dialogue Ratio
                                        </span>
                                        <span className="font-bold font-mono text-ink-900">
                                            {Math.round(
                                                (voiceDna.perceptualProfile?.dialogueRatio || 0) *
                                                    100
                                            )}
                                            %
                                        </span>
                                    </div>
                                </div>

                                {Array.isArray(voiceDna.signatureLexicon) &&
                                    voiceDna.signatureLexicon.length > 0 && (
                                        <div>
                                            <div className="text-xs font-bold uppercase font-mono text-ink-500 mb-1.5">
                                                Protected Signature Lexicon
                                            </div>
                                            <div className="flex flex-wrap gap-1.5">
                                                {voiceDna.signatureLexicon.map((tok, i) => (
                                                    <span
                                                        key={i}
                                                        className="px-2.5 py-0.5 rounded-full bg-gold-tint border border-gold-edge text-gold-ink text-xs font-mono font-semibold"
                                                    >
                                                        {typeof tok === 'object'
                                                            ? `${tok.lemma} (${tok.count})`
                                                            : tok}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                {Array.isArray(voiceDna.exemplars) &&
                                    voiceDna.exemplars.length > 0 && (
                                        <div className="space-y-2">
                                            <div className="text-xs font-bold uppercase font-mono text-ink-500">
                                                Top-Decile Gold-Standard Exemplars
                                            </div>
                                            {voiceDna.exemplars.map((ex, i) => (
                                                <div
                                                    key={i}
                                                    className="p-3 rounded-xl bg-inset border border-edge-strong space-y-1"
                                                >
                                                    <div className="flex items-center justify-between text-[0.6875rem] font-mono text-gold-ink">
                                                        <span>
                                                            {ex.source_anchor} ({ex.mode})
                                                        </span>
                                                        <span>{ex.stylisticNotes}</span>
                                                    </div>
                                                    <p className="text-xs font-serif italic text-ink-800 line-clamp-3">
                                                        &quot;{ex.verbatimText}&quot;
                                                    </p>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                            </div>
                        )}
                    </div>

                    {/* AestheticConstitution & .novelignore Rule Manager */}
                    <div className="bg-surface p-6 rounded-2xl border border-edge shadow-sm space-y-4">
                        <div className="flex items-center justify-between border-b border-edge-soft pb-3">
                            <div>
                                <h3 className="text-base font-bold font-serif text-ink-900 flex items-center gap-2">
                                    <ShieldCheck size={18} className="text-gold-ink" />{' '}
                                    &lt;AestheticConstitution&gt; &amp; .novelignore
                                </h3>
                                <p className="text-xs text-ink-500">
                                    Immutable artistic constraints &amp; intentional stylistic
                                    exemptions that veto false-positive edits.
                                </p>
                            </div>
                            <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-gold-tint border border-gold-edge text-gold-ink font-bold">
                                Phase 1A
                            </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                            <div className="min-w-0 bg-inset p-3 rounded-xl border border-edge-soft">
                                <span className="text-[0.625rem] font-mono uppercase text-ink-500 block">
                                    Genre Contract
                                </span>
                                <span className="block font-bold text-ink-900 break-words">
                                    {constitution.genreAndSubgenre?.primary ||
                                        constitution.genreContract?.primaryGenre ||
                                        'Literary Fiction'}{' '}
                                    ({constitution.genreAndSubgenre?.audienceExpectationTier || 'UPMARKET'})
                                </span>
                            </div>
                            <div className="bg-inset p-3 rounded-xl border border-edge-soft">
                                <span className="text-[0.625rem] font-mono uppercase text-ink-500 block">
                                    POV &amp; Psychic Distance
                                </span>
                                <span className="block font-bold text-ink-900 break-words">
                                    {constitution.narrativePOVContract?.globalType} (PD{' '}
                                    {constitution.narrativePOVContract?.psychicDistanceRange?.min ??
                                        1.5}
                                    –
                                    {constitution.narrativePOVContract?.psychicDistanceRange?.max ??
                                        3.5}
                                    )
                                </span>
                            </div>
                            <div className="bg-inset p-3 rounded-xl border border-edge-soft sm:col-span-2">
                                <span className="text-[0.625rem] font-mono uppercase text-ink-500 block">
                                    Authorial Persona &amp; Anti-Patterns
                                </span>
                                <span className="font-serif italic text-ink-800">
                                    {constitution.authorialDirectives?.persona} —{' '}
                                    {constitution.authorialDirectives?.strictAntiPatterns}
                                </span>
                            </div>
                        </div>

                        {/* .novelignore Rule Builder */}
                        <div className="pt-3 border-t border-edge-soft space-y-3">
                            <div className="text-xs font-bold uppercase font-mono text-ink-700">
                                .novelignore Intentional Style Exemptions ({activeOverrides.length})
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <select
                                    value={novelIgnoreDraftRule.rule_type}
                                    onChange={(e) =>
                                        setNovelIgnoreDraftRule((prev) => ({
                                            ...prev,
                                            rule_type: e.target.value
                                        }))
                                    }
                                    className="bg-inset border border-edge-strong rounded-xl px-2.5 py-1.5 text-xs font-mono text-ink-800 outline-none focus:border-gold"
                                >
                                    <option value="ALLOW_PHRASE">ALLOW_PHRASE</option>
                                    <option value="EXEMPT_SCENE">EXEMPT_SCENE</option>
                                    <option value="IGNORE_DEFECT_CLASS">IGNORE_DEFECT_CLASS</option>
                                </select>
                                <input
                                    type="text"
                                    value={novelIgnoreDraftRule.pattern}
                                    onChange={(e) =>
                                        setNovelIgnoreDraftRule((prev) => ({
                                            ...prev,
                                            pattern: e.target.value
                                        }))
                                    }
                                    placeholder="Phrase, sc_0_0, or defect class..."
                                    className="bg-inset border border-edge-strong rounded-xl px-3 py-1.5 text-xs font-mono text-ink-900 outline-none focus:border-gold"
                                />
                                <button
                                    type="button"
                                    onClick={handleAddNovelIgnoreRule}
                                    className="bg-btn hover:bg-btn-hover text-btn-ink rounded-xl px-3 py-1.5 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                                >
                                    <Plus size={13} /> Add Exemption
                                </button>
                            </div>

                            <div className="space-y-1.5 max-h-48 overflow-y-auto">
                                {activeOverrides.length === 0 ? (
                                    <p className="text-xs text-ink-400 italic py-2">
                                        No custom .novelignore exemptions added yet.
                                    </p>
                                ) : (
                                    activeOverrides.map((r, idx) => (
                                        <div
                                            key={idx}
                                            className="flex items-center justify-between px-3 py-2 rounded-xl bg-inset border border-edge-strong text-xs font-mono"
                                        >
                                            <div className="truncate">
                                                <span className="font-bold text-gold-ink">
                                                    [{r.rule_type || 'ALLOW_PHRASE'}]
                                                </span>{' '}
                                                <span className="text-ink-900">
                                                    {r.pattern || r.phrase || r.reason || 'Exemption'}
                                                </span>
                                            </div>
                                            <button
                                                onClick={() => handleRemoveNovelIgnoreRule(idx)}
                                                className="text-ink-400 hover:text-blush-600 p-1 cursor-pointer"
                                                title="Remove rule"
                                            >
                                                <Trash2 size={12} />
                                            </button>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    </div>
                </div>
    );
}
