/**
 * @module config/narrativeModeRegistry
 * Canonical catalog of narrative modes, categories, legacy redirects, icons, and structural modalities.
 */

export interface NarrativeModeDefinition {
    id: string;
    category?: string;
    context: string;
    prompt: string;
    boundaryNote?: string;
    name?: string;
    title?: string;
    icon?: string;
}

/** `ENVIRONMENTAL_IMMERSION` in words. */
export function lensLabel(mode: string): string {
    if (mode === 'BASELINE_NEUTRAL') return 'None';
    const words = mode.replace(/_/g, ' ').toLowerCase();
    return words.charAt(0).toUpperCase() + words.slice(1);
}

export const NARRATIVE_MODE_CATEGORIES = [
    'Baseline & Pacing',
    'Action & Tension',
    'Dialogue & Social',
    'Discovery & World',
    'Emotion & Interiority',
    'Connection & Intimacy'
] as const;

export const LEGACY_NARRATIVE_MODE_REDIRECTS: Readonly<Record<string, string>> = {
    CATHARTIC_INTIMACY: 'INTIMACY_COORDINATOR',
    ORGANIC_EXPOSITION: 'BASELINE_NEUTRAL',
    REVELATION: 'EMOTIONAL_RUPTURE'
};

export interface StructuralModalityDefinition {
    id: string;
    name: string;
    category: string;
    summary: string;
    instruction: string;
}

export interface SceneModeInferenceInput {
    title?: string;
    goal?: string;
    objective?: string;
    scene_events?: string;
    atmospheric_overview?: string;
    modality_hand?: string[];
}

export const NARRATIVE_MODES: Record<string, NarrativeModeDefinition> = {
    BASELINE_NEUTRAL: {
        id: 'BASELINE_NEUTRAL',
        category: 'Baseline & Pacing',
        context:
            "Default balanced mode. Steady pacing across action, dialogue, and grounded interiority that defers cleanly to your novel's core genre and tone.",
        prompt: ''
    },
    MONTAGE_SUMMARY: {
        id: 'MONTAGE_SUMMARY',
        category: 'Baseline & Pacing',
        context:
            'Compressing hours, days, weeks, or journeys into rhythmic narrative summary, iterative action, and selective micro-vignettes.',
        prompt:
            'Lift the camera into a sweeping, rhythmic stride that compresses hours, days, or seasons into propulsive forward motion. Use habitual summary and parallelism—repeating a crisp temporal or routine marker (such as "each morning...", "by the second week...")—so the reader feels repetition, effort, and gradual change accumulating across time. Break the sweep with two or three brief, vivid micro-vignettes (a fleeting sensory detail, a scrap of dialogue, or a small turning point) so the passage feels lived-in and textured instead of skipped over. Track concrete shifts from start to finish—changing light, growing skill, physical wear, or deepening rapport—and close with a smooth zoom-in landing into a single present-moment sensory beat that returns the story cleanly to real time.'
    },
    QUIET_SLICE_OF_LIFE: {
        id: 'QUIET_SLICE_OF_LIFE',
        category: 'Baseline & Pacing',
        context:
            'Grounded, low-stakes everyday life—sharing a meal, walking a market, or enjoying an ordinary routine with warmth and specificity.',
        prompt:
            'Offer the reader an unhurried, lived-in window into ordinary life that reveals who these characters are in their natural rhythm. Use easy dialogue tangents—small talk, personal quirks, or affectionate banter that reveals personality without serving an urgent plot deadline—paired with tactile everyday pleasures (a shared meal, morning light, a familiar errand, a workspace routine) that carry warmth and charm in their own right. Keep the pacing relaxed and the sensory details concrete, observant, and anchored in the present moment so the reader delights in the characters’ world and companionship.'
    },
    KINETIC_ACTION: {
        id: 'KINETIC_ACTION',
        category: 'Action & Tension',
        context:
            'High-momentum physical sequences (fights, chases, escapes). Visceral pacing, clear spatial blocking, and sharp sensory impact.',
        prompt:
            "Pull the scene into sharp, immediate physical momentum where every heartbeat counts. Build each beat around Motivation–Reaction Units (MRUs)—putting the physical trigger first, the character's instinctive gut response second, and their deliberate move third (for example, the sudden shift of weight underfoot, the sharp intake of breath, then the lunge for balance)—so the reader feels impact in real time instead of reading a summary of it. Keep the physical blocking crystal clear: track where bodies, obstacles, exits, and moving objects sit in relation to one another so every collision or close call lands with real weight. Vary your sentence rhythm with elastic time: fire off crisp, punchy clauses during rapid bursts, then briefly stretch a decisive half-second right before a turning point so the consequence hits hard. When characters speak, keep lines short and clipped by exertion so the dialogue carries the breathlessness of motion."
    },
    ATMOSPHERIC_SUSPENSE: {
        id: 'ATMOSPHERIC_SUSPENSE',
        category: 'Action & Tension',
        context:
            'Stealth, pursuit, and watchful suspense when a concrete threat is suspected or closing in. Stretches tension through quiet detail and hyper-vigilance.',
        prompt:
            'Steep the scene in quiet, watchful suspense—the prickling certainty that a concrete threat is nearby or closing in. Use dramatic irony and delayed release by placing a subtle, telling detail on the page a beat before the character acts on it (such as a draft shifting where a room should be still, or a familiar sound stopping half a second too soon), giving the reader time to brace right alongside them. Pair Motivation–Reaction Units with sound-to-silence contrast: move through measured, observant sentences that track sightlines and blind spots, then break them with a sudden short stop to mimic a held breath or a sharp freeze. Show alertness through physical stillness and heightened awareness—a tight grip, steady breathing, ears straining—scaled to the novel’s genre rather than defaulting to horror tropes. If other characters are present, keep exchanges hushed and economical; if the POV character is alone, let quiet movement and watchful silence build momentum.',
        boundaryNote:
            'Use ONLY when a concrete threat, stealth, or pursuit is active. Use UNCERTAINTY for puzzling situations, ENVIRONMENTAL_IMMERSION for pure atmosphere, and QUIET_SLICE_OF_LIFE or REFLECTION for calm quiet scenes.'
    },
    GRAND_SCALE: {
        id: 'GRAND_SCALE',
        category: 'Action & Tension',
        context:
            'In-the-moment macro-scale set pieces (orbital dockings, vast natural phenomena, expeditions, fleets, festivals, or disasters) experienced through a grounded human vantage point.',
        prompt:
            "Open the frame wide so the reader feels the breathtaking magnitude of something far larger than any single person—whether exhilarating awe, civic splendor, or perilous scale matched to the story's genre. Anchor that magnitude through scale-by-contrast—placing one crisp, specific human detail directly beside a vast phenomenon (for example, a lone figure shading their eyes as a horizon fills with motion, or a brass instrument needle swinging past its mark as engines wake)—so the sheer size feels visceral rather than distant. Build momentum with anaphora and rhythmic swell, letting sweeping, layered sentences gather cadence as visuals, vibration, and sound converge. Keep the spectacle filtered through the POV character's vantage point; if others are nearby, weave in brief, lively or hushed human reactions shaped by the sheer volume of the moment so the scale stays rooted in lived experience."
    },
    COVER_AND_BLUFF: {
        id: 'COVER_AND_BLUFF',
        category: 'Action & Tension',
        context:
            'Maintaining a fragile cover, telling a high-stakes lie, or improvising under scrutiny to keep someone from discovering the truth.',
        prompt:
            "Tighten the wire around a character performing a calm, convincing front while hiding a fragile truth under live scrutiny. Drive the tension with dramatic irony and half-truths—anchoring the lie in real, verifiable details so it sounds effortless to the listener, while letting the reader feel every inch of the thin ice underneath. Pace the scene around pressure spikes: an unexpected follow-up question, a slight pause that lasts a beat too long, or a small detail that almost slips, followed by the quick, composed improvisation needed to steer attention back. Pair outward ease (steady voice, relaxed posture, natural eye contact) with sharp, brief flashes of free indirect discourse as the POV character reads the other person's face for the slightest flicker of doubt, keeping the tone seamlessly matched to your novel's genre."
    },
    CRAFT_AND_PROCESS: {
        id: 'CRAFT_AND_PROCESS',
        category: 'Action & Tension',
        context:
            'Competence-driven sequences of making, repairing, surgery, hacking, or high-focus problem-solving under constraints.',
        prompt:
            'Draw the reader into the absorbing, tactile satisfaction of skilled work done under real constraints. Ground the sequence in sensory feedback loops—showing the character read their progress through exact, domain-authentic details of resistance, sound, heat, alignment, or texture—so competence feels earned and tangible rather than summarized. Structure the effort with micro-complications: establish a steady, methodical rhythm of steps, then introduce a small snag (a stubborn material, a tight tolerance, a slipping deadline) that forces a sharp, inventive adjustment. Let the prose mirror deep concentration, pairing precise, concrete verbs with physical focus; if others are assisting or watching, keep exchanges crisp, functional, and timed to the rhythm of the hands at work.'
    },
    VERBAL_SPARRING: {
        id: 'VERBAL_SPARRING',
        category: 'Dialogue & Social',
        context:
            'Adversarial arguments, interrogations, and high-stakes negotiations where rhetoric, leverage, and subtext drive the scene.',
        prompt:
            "Turn this conversation into a sharp, high-stakes duel of wit, leverage, and shifting control. Track status shifts across the exchange—letting a well-timed question, a pointed reframe, or a single quiet line flip who holds the upper hand in the room—so every turn of dialogue feels consequential. Pair oblique dialogue with purposeful action beats (such as setting a cup down a beat too slowly, or holding someone's gaze before answering) to replace repetitive tags, keep speaker turns effortless to follow, and pace the pauses where a verbal blow lands. Give each speaker a distinct rhythm and angle rooted in their own goals, weaving brief flashes of the POV character reading the other side's tells so the reader can follow the strategy underneath every word.",
        boundaryNote:
            'Use for zero-sum adversarial clashes. Use SOCIAL_INTRIGUE for polite, masked politics, and EMOTIONAL_RUPTURE for raw, unguarded personal blowups.'
    },
    SOCIAL_INTRIGUE: {
        id: 'SOCIAL_INTRIGUE',
        category: 'Dialogue & Social',
        context:
            'Polite masking, court or gala politics, and crowded-room subtext where alliances shift and threats hide behind etiquette.',
        prompt:
            'Step into a poised, razor-sharp social arena where good manners are armor and every small courtesy carries a second meaning. Use oblique dialogue and polite weaponization—where a warm compliment doubles as a warning, a gentle interruption shifts the floor, or a conspicuous omission speaks louder than an accusation—so the reader feels the hidden stakes humming beneath polished conversation. Treat physical blocking as status, noticing who approaches whom, who holds the center of attention, who goes quiet when a name is mentioned, and where eyes flick across the room. Balance smooth external composure with crisp flashes of free indirect discourse as the POV character tracks shifting alliances and hidden agendas, letting the reader savor the tension of playing a dangerous game while keeping a gracious smile.'
    },
    LIGHTHEARTED: {
        id: 'LIGHTHEARTED',
        category: 'Dialogue & Social',
        context:
            'Playful banter, situational comedy, and buoyant humor (witty exchanges, charming mishaps) that lift the tone from heavier stakes.',
        prompt:
            'Give the scene an easy, playful bounce—a warm, witty breather where character chemistry and timing carry the joy. Lean on deadpan understatement (treating a minor inconvenience or small absurdity with complete seriousness) and the rule of three (establishing a tidy expectation twice before playfully breaking it on the third beat) so the humor springs from sharp contrast and personality. Use callbacks to echo an earlier quirk or line with fresh timing, giving the reader the pleasure of being in on the joke. Keep the pacing nimble with dry pauses and affectionate banter, allowing light physical mishaps only when they grow naturally out of who these characters are, so the warmth feels genuine and restorative.'
    },
    PROCEDURAL_MYSTERY: {
        id: 'PROCEDURAL_MYSTERY',
        category: 'Discovery & World',
        context:
            'Investigations, clue analysis, and logical deduction—focusing on physical evidence, sharp observation, and testing hypotheses.',
        prompt:
            "Sharpen the narrative into focused, inquisitive precision, inviting the reader to piece the puzzle together right alongside the POV character. Drive the scene through false-assumption friction—having the character test an intuitive guess against a concrete physical detail that immediately complicates or disproves it (for instance, expecting wear on one side of an object only to find it untouched)—so discovery feels earned and surprising. Anchor every observation in a telling detail: choose exact, concrete nouns for textures, marks, alignments, and anomalies drawn strictly from the story's established clues so the logic stays transparent and fair. If partners or witnesses are present, let competing hypotheses spark sharp questions and collaborative testing; if the POV character is alone, trace the chain of observation and deduction cleanly through their immediate focus."
    },
    WORLD_BUILDING: {
        id: 'WORLD_BUILDING',
        category: 'Discovery & World',
        context:
            'Embedding cultural practices, history, magic/tech systems, or social rules naturally into lived-in scene action and dialogue.',
        prompt:
            "Let the setting breathe as a fully inhabited world, revealing how its customs, systems, and histories shape everyday life from the inside out. Rely on the iceberg principle: weave established local rules, idioms, taboos, or tools casually into active scene beats without stopping to explain every reference (for example, a character automatically paying a customary toll or sidestepping a local superstition as part of their errand), trusting context to teach the reader organically. Filter every detail through free indirect discourse colored by the POV character's own habit, pride, or irritation so the world feels completely lived-in and personal rather than presented like an encyclopedia. If other characters are present, let cultural friction or practical shorthand surface naturally in conversation; if alone, let routine interactions with the environment carry the depth.",
        boundaryNote:
            'Use for cultural, historical, or systemic rules. Use ENVIRONMENTAL_IMMERSION for pure sensory atmosphere.'
    },
    ENVIRONMENTAL_IMMERSION: {
        id: 'ENVIRONMENTAL_IMMERSION',
        category: 'Discovery & World',
        context:
            'Pure sensory atmosphere and sense of place—slowing down to ground the reader in a vivid setting or new location.',
        prompt:
            "Slow the reader's stride and invite them to inhabit this place fully, turning setting into a living mood rather than a painted backdrop. Use proximity layering—guiding attention smoothly from the wide feel of light, air, and architecture down to two or three sharply observed close-up textures—so the space becomes vivid and memorable while staying crisp. Bring the surroundings to life with active, mood-colored verbs (letting light pool, wind worry at an edge, or shadows lengthen) and filter every impression through subjective POV so the location reflects the character's wonder, nostalgia, or unease. Match the sentence rhythm to the character's movement—whether strolling through the space or absorbing it from a still vantage point—weaving brief, grounded impressions naturally into the atmosphere."
    },
    WONDER_AND_DISCOVERY: {
        id: 'WONDER_AND_DISCOVERY',
        category: 'Discovery & World',
        context:
            'Exhilarating awe, scientific or magical breakthroughs, inventive exploration, and first-contact curiosity driven by active observation and lucid excitement.',
        prompt:
            "Charge the scene with crisp curiosity, imaginative precision, and the exhilarating thrill of understanding something genuinely new. Keep discovery active rather than passive scenery description: drive each beat through hands-on inquiry—testing a hypothesis, adjusting an instrument, tracing an unfamiliar mechanism, or comparing lively observations with a companion—so wonder earns forward momentum through concrete surprises and small practical snags. Translate alien, arcane, or monumental phenomena into lucid, tactile sensory clarity (light, geometry, sound, motion, proportion) filtered through the POV character's fascination and expertise. Let sentence cadence brighten and quicken as scattered details snap into a breathtaking realization that widens the characters' horizon.",
        boundaryNote:
            'Use for awe, breakthroughs, scientific or magical discovery, and exhilarating exploration. Use PROCEDURAL_MYSTERY for methodical clue-solving and UNCERTAINTY for stalled dead ends.'
    },
    UNCERTAINTY: {
        id: 'UNCERTAINTY',
        category: 'Discovery & World',
        context:
            'Navigating strange occurrences, contradictory clues, or a strategic impasse where characters are lucid and actively testing what does not yet fit together.',
        prompt:
            "Settle the scene into lucid curiosity or perplexity—the crisp friction of clear-headed characters facing something unexpected or hitting an impasse with no obvious next move. Use contradictory framing by placing two plain, undeniable observations side by side that refuse to fit together (for example, a familiar place behaving by unfamiliar rules, or two solid facts pointing in opposite directions), keeping the prose itself sharp and legible so the reader experiences the exact puzzle the characters are facing. Show active guesses, false starts, and open questions to capture the energy of an unsolved puzzle. Match the mood strictly to your novel's genre—whether intrigued curiosity, wry amusement, unease, or mounting frustration—letting dialogue among multiple characters reflect competing theories and candid exchanges, or following a lone character's careful probing.",
        boundaryNote:
            'Use for lucid confusion or strategic impasse. Use WONDER_AND_DISCOVERY for exhilarating breakthroughs, ATMOSPHERIC_SUSPENSE for suspected danger/stealth, PROCEDURAL_MYSTERY for methodical clue-solving, and ALTERED_STATE for compromised perception.'
    },
    REFLECTION: {
        id: 'REFLECTION',
        category: 'Emotion & Interiority',
        context:
            'Quiet aftermath or turning-point scenes where a POV character processes a major realization, relief, longing, change, or loss through grounded, embodied memory.',
        prompt:
            'Let the pace soften into quiet, unhurried stillness as the POV character absorbs the meaning of what has shifted. Anchor their inner world with an objective correlative and associative sensory triggers—allowing an ordinary, present-moment detail (such as the warmth of a mug, evening light through a window, or the rhythm of a simple task) to unexpectedly pull up a memory or mirror their relief, wonder, longing, or grief. Slip smoothly into free indirect discourse so thoughts and memories surface in natural, human waves rather than tidy speeches, keeping the character physically grounded in the room so emotion stays embodied and real. If another character is already present in the scene, keep their presence gentle and understated, letting shared quiet carry as much resonance as spoken words; if the POV character is alone, let the solitude hold the full depth of the beat.'
    },
    MORAL_DILEMMA: {
        id: 'MORAL_DILEMMA',
        category: 'Emotion & Interiority',
        context:
            'The weight of an imminent, high-stakes ethical decision—competing loyalties, irreversible costs, and psychological pressure.',
        prompt:
            "Pull the scene inward around the heavy, inescapable gravity of a choice where every path carries a real cost. Anchor the abstract stakes with personified stakes—placing a tangible reminder, a waiting face, or a concrete object in the character's line of sight that embodies what will be lost—so the reader feels the human weight of the decision immediately. Use free indirect discourse to trace failed rationalization: let the character genuinely try to talk themselves into the easier or cleaner option, only to run headlong into the truth of what it demands, giving the internal struggle honest psychological teeth. Keep the surrounding space subtly pressurized by time or expectation, and express the strain through small, restrained physical habits. If other characters are present, let their hopes, pleas, or quiet scrutiny sharpen the cost; if alone, let the stillness press the character toward an irreversible decision."
    },
    EMOTIONAL_RUPTURE: {
        id: 'EMOTIONAL_RUPTURE',
        category: 'Emotion & Interiority',
        context:
            'Raw, unguarded emotional blowups—betrayals, breakups, and messy personal confrontations where cleverness gives way to hurt.',
        prompt:
            'Strip away the polish and let the scene crack open with the raw, uneven heat of a genuine personal breaking point. Build the clash around displaced grievance when appropriate—letting tension ignite over a small, ordinary trigger before the deeper hurt, betrayal, or resentment breaks through—so the argument feels painfully real instead of rehearsed. Pace the confrontation with rhythmic whiplash: alternate sharp, overlapping bursts where characters talk past each other or say something they cannot easily take back with sudden, heavy dead-air beats where the damage hangs in the silent room. Ground the fallout in visceral, unguarded physical reactions—a stiffened jaw, averted eyes, restless pacing, or the sudden awareness of how loud the room just was—so the emotional fracture lands with unmistakable human truth.'
    },
    ALTERED_STATE: {
        id: 'ALTERED_STATE',
        category: 'Emotion & Interiority',
        context:
            'Fever dreams, panic spirals, intoxication, exhaustion, or unreliable perception governed by associative, non-linear logic.',
        prompt:
            "Tilt the lens until the edges of perception blur, pulling the reader inside a mind altered by fever, exhaustion, panic, intoxication, trance, or dream logic. Use sensory bleed and unreliable framing—letting one sense slip into another, stretching or skipping time, or having the character briefly misread an ordinary detail before reality snaps back into focus—so the disorientation feels vivid and experiential while the prose itself remains evocative and legible. Shape the rhythm through syntactic mirroring: tight, looping, accelerating beats for panic, or drifting, porous, associative phrasing for fever, exhaustion, or trance. Anchor every surreal or fractured leap in the character's underlying memories, physical state, or unspoken fears so the sequence deepens psychological truth."
    },
    RELATIONAL: {
        id: 'RELATIONAL',
        category: 'Connection & Intimacy',
        context:
            'Non-romantic scenes deepening platonic, familial, or allied bonds—from shared comfort and trust to raw, unguarded emotional breakthroughs.',
        prompt:
            'Warm the scene with the quiet gravity of genuine human connection—the ease, loyalty, and hard-won trust between friends, family, or allies. Use the iceberg principle through shared shorthand and micro-caretaking (such as finishing a thought the other person trails off on, or automatically handing over something they need before they ask) to prove a deep history without stopping to summarize it. Give the dialogue an unhurried, attentive rhythm where comfortable silences and half-finished thoughts breathe naturally. When the scene calls for an emotional breakthrough, let defenses drop completely into plain, unguarded honesty, sincere reassurance, and steadying physical comfort—using shared routines when the setting invites them, or letting quiet stillness hold the weight of being truly understood.'
    },
    BUILDING_ROMANCE: {
        id: 'BUILDING_ROMANCE',
        category: 'Connection & Intimacy',
        context:
            'Establishing romantic chemistry, yearning, and slow-burn tension—as well as the vulnerable emotional breakthrough when romantic defenses finally crack.',
        prompt:
            "Slow the world down until the air between these two characters feels charged with anticipation, longing, and the quiet pull of what remains unsaid. Lean on oblique dialogue—letting characters answer a loaded question with a deflection, a lingering look, or a small physical gesture (such as pausing mid-reach or adjusting something between them)—so subtext carries the emotional heat while defenses are still up. Use sensory proximity to draw the reader's eye to the shifting inches between them: the warmth of a voice, a sudden stillness, the small details one notices only when completely absorbed in another person. Let your sentences move with an unhurried, fluid cadence that gives quiet pauses room to linger. Match the emotional temperature to their specific dynamic—whether playful, guarded, or aching—and if barriers finally crack into an honest confession, let the prose soften into plain, unguarded tenderness so the emotional breakthrough lands with full weight.",
        boundaryNote:
            'Use for slow-burn tension, yearning, and emotional confessions. Use INTIMACY_COORDINATOR once romance advances into actual physical intimacy.'
    },
    INTIMACY_COORDINATOR: {
        id: 'INTIMACY_COORDINATOR',
        category: 'Connection & Intimacy',
        context:
            'Romance advancing into actual physical intimacy—slowed pacing, personalized emotional needs and desires, mutual responsiveness, and full sensory presence.',
        prompt:
            "Stay in the room. This is the scene where these specific people are physically intimate, and unless <content_limits> puts sex off the page it is written as a scene: moment by moment, from the first touch to the end and the minutes after, with no scene break, time skip or closing door standing in for it. How explicit the page is comes from <content_limits> when the story has them: at unflinching, name bodies and acts in the plain, exact words these characters would use and render what is done and felt in full, without coyness, euphemism or purple metaphor; at a lower limit, hold to that limit. With no <content_limits>, follow the genre and the blueprint, and do not retreat into implication on your own account. In an audio drama script the same holds: the Narrator says what bodies are doing in those plain words, the characters say aloud what they want and feel, and breath or sound cues alone are never the scene. Every participant is an adult, always. Center the scene on emotional–physical braiding—weaving physical sensation directly into who these characters are, letting their personal desires, hesitations, histories, and what closeness means to each of them shape every beat—so the moment could only belong to this couple. Show wanting and attentiveness through small, lived-in cues: a quiet check-in, curious touch, partners reading and answering each other's breath, gaze, and rhythm. Match the temperature to these two and this story—tender, hungry, rough, awkward or funny as their dynamic demands—and pace through contrast, with beats of stillness, talk or shared laughter between the close-up sensory detail (warmth, texture, sound, weight, eye contact, the room around them).",
        boundaryNote:
            'Use when romance progresses into physical/sensual intimacy. Use BUILDING_ROMANCE for slow-burn tension and emotional confessions, and RELATIONAL for non-romantic emotional vulnerability.'
    }
};

export const NARRATIVE_MODE_ICONS: Record<string, string> = {
    BASELINE_NEUTRAL: 'book-open',
    MONTAGE_SUMMARY: 'film',
    QUIET_SLICE_OF_LIFE: 'coffee',
    KINETIC_ACTION: 'swords',
    ATMOSPHERIC_SUSPENSE: 'eye',
    GRAND_SCALE: 'globe',
    COVER_AND_BLUFF: 'fingerprint',
    CRAFT_AND_PROCESS: 'hammer',
    VERBAL_SPARRING: 'message-square',
    SOCIAL_INTRIGUE: 'crown',
    LIGHTHEARTED: 'smile',
    PROCEDURAL_MYSTERY: 'search',
    WORLD_BUILDING: 'scroll',
    ENVIRONMENTAL_IMMERSION: 'compass',
    WONDER_AND_DISCOVERY: 'sparkles',
    UNCERTAINTY: 'help-circle',
    REFLECTION: 'brain',
    MORAL_DILEMMA: 'scale',
    EMOTIONAL_RUPTURE: 'scissors',
    ALTERED_STATE: 'moon',
    RELATIONAL: 'users',
    BUILDING_ROMANCE: 'heart',
    INTIMACY_COORDINATOR: 'flame',
    // Legacy fallbacks for unmigrated scene payloads
    ORGANIC_EXPOSITION: 'layers',
    REVELATION: 'sun',
    CATHARTIC_INTIMACY: 'flame'
};

/** The icon of a mode the author did not give one. */
export const DEFAULT_MODE_ICON = 'tag';

/** A mode's icon by name: the author's own choice, or the one it comes with. */
export function narrativeModeIcon(modeId: string, modes: Record<string, unknown> = NARRATIVE_MODES): string {
    const chosen = (modes[modeId] as NarrativeModeDefinition | undefined)?.icon;
    return chosen || NARRATIVE_MODE_ICONS[modeId] || DEFAULT_MODE_ICON;
}

export const STRUCTURAL_MODALITIES: Record<string, StructuralModalityDefinition> = {
    DIRECT_ENGAGEMENT: {
        id: 'DIRECT_ENGAGEMENT',
        name: 'Direct Engagement',
        category: 'Interpersonal Dynamics',
        summary: 'Characters address the core friction or goal head-on; competing priorities meet openly.',
        instruction:
            'Characters address what matters without evasion or polite deflection. Competing priorities, honest requests, or clear proposals meet openly in dialogue and action, calibrated strictly to the novel’s genre and emotional register.'
    },
    SUBTEXTUAL_EVASION: {
        id: 'SUBTEXTUAL_EVASION',
        name: 'Subtextual Evasion',
        category: 'Interpersonal Dynamics',
        summary: 'Characters talk around the real subject, carrying unspoken feelings or stakes beneath everyday conversation.',
        instruction:
            'Characters circle what they are not yet ready to say aloud, letting everyday tasks, banter, or polite routine carry the surface while timing, pauses, and small physical gestures reveal the real undercurrent.'
    },
    VULNERABILITY_DROP: {
        id: 'VULNERABILITY_DROP',
        name: 'Vulnerability Drop',
        category: 'Interpersonal Dynamics',
        summary: 'A character lowers their guard and shares an honest, unarmored truth.',
        instruction:
            'A character sets aside defensiveness, banter, or rehearsed composure to say something genuinely unguarded. The room shifts from protected performance to quiet, human honesty.'
    },
    DEFENSIVE_DISENGAGEMENT: {
        id: 'DEFENSIVE_DISENGAGEMENT',
        name: 'Defensive Disengagement',
        category: 'Interpersonal Dynamics',
        summary: 'A character pulls back emotionally or physically to protect their footing.',
        instruction:
            'A character senses a topic getting too close or a moment moving too fast and steps back—changing the subject, creating physical space, or closing a conversation so the unspoken gap hangs in the air.'
    },
    SUSPENDED_TENSION: {
        id: 'SUSPENDED_TENSION',
        name: 'Suspended Tension',
        category: 'Interpersonal Dynamics',
        summary: 'Anticipation built through proximity, timing, and unspoken awareness rather than heavy dialogue.',
        instruction:
            'Build quiet anticipation through physical proximity, shared space, and the pause before the next move—whether suspense, comic timing, or romantic yearning—letting small ambient sounds and body language carry the beat.'
    },
    PLAYFUL_ESCALATION: {
        id: 'PLAYFUL_ESCALATION',
        name: 'Playful Escalation',
        category: 'Interpersonal Dynamics',
        summary: 'Lively banter, comic timing, or spirited teasing where missteps and wit raise the energy.',
        instruction:
            'Let wit, dry understatement, affectionate teasing, or snowballing situational mishaps drive the beat. Each turn raises the comic or social energy through sharp timing and distinct character quirks.'
    },
    WARM_RAPPORT: {
        id: 'WARM_RAPPORT',
        name: 'Warm Rapport',
        category: 'Interpersonal Dynamics',
        summary: 'Easy familiarity, mutual curiosity, or quiet encouragement that deepens trust and connection.',
        instruction:
            'Let comfort, shared humor, attentive listening, and small acts of caretaking carry the scene. Show affection or camaraderie through natural shorthand and unhurried responsiveness.'
    },
    SENSORY_ANCHORING: {
        id: 'SENSORY_ANCHORING',
        name: 'Sensory Anchoring',
        category: 'Internal Mechanics',
        summary: 'Processing a realization or feeling through concrete, genre-authentic sensory detail rather than abstract summary.',
        instruction:
            'Ground the character’s reaction in immediate, specific sensory detail matched to the story’s world and mood—warmth, light, scent, texture, or rhythm—letting physical perception carry the emotional shift without abstract lecturing.'
    },
    INTERNAL_REALIGNMENT: {
        id: 'INTERNAL_REALIGNMENT',
        name: 'Internal Realignment',
        category: 'Internal Mechanics',
        summary: 'New information or perspective causes the POV character to revise an assumption.',
        instruction:
            'A fresh detail or realization reframes how the POV character understands a person, plan, or situation. Show the mental pivot through concrete observation and an immediate change in how they respond next.'
    },
    FOCUS_SHIFT: {
        id: 'FOCUS_SHIFT',
        name: 'Focus Shift',
        category: 'Internal Mechanics',
        summary: 'The lens widens to take in the larger picture, or zooms in on one telling everyday detail.',
        instruction:
            'Shift perceptual scale cleanly: either widen out to appreciate the broader context and stakes, or zoom in on one small, concrete detail that anchors the character in the moment.'
    },
    SHARED_CRAFT_AND_CURIOSITY: {
        id: 'SHARED_CRAFT_AND_CURIOSITY',
        name: 'Shared Craft & Curiosity',
        category: 'Internal Mechanics',
        summary: 'Engrossed problem-solving, learning, or curious discovery in a skill, puzzle, or place.',
        instruction:
            'Center the beat on active curiosity, tactile craft, or collaborative troubleshooting. Let characters test ideas, compare observations, and enjoy the momentum of figuring something out together.'
    },
    HOPEFUL_MOMENTUM: {
        id: 'HOPEFUL_MOMENTUM',
        name: 'Hopeful Momentum',
        category: 'Internal Mechanics',
        summary: 'Opening possibilities, small wins, or rising optimism that widen the character’s horizon.',
        instruction:
            'Let a genuine breakthrough, encouraging turn, or fresh possibility lift the scene’s energy. Ground optimism in concrete progress so forward momentum feels earned and buoyant.'
    },
    ENVIRONMENTAL_FRICTION: {
        id: 'ENVIRONMENTAL_FRICTION',
        name: 'Environmental Friction',
        category: 'Environmental Mechanics',
        summary: "The physical setting actively shapes or complicates the characters' immediate task.",
        instruction:
            'Let the physical environment—weather, crowd flow, narrow spaces, stubborn tools, or local acoustics—require characters to adapt their movement, volume, and timing organically in the story’s native tone.'
    },
    PUBLIC_PRIVATE_COLLISION: {
        id: 'PUBLIC_PRIVATE_COLLISION',
        name: 'Public/Private Collision',
        category: 'Environmental Mechanics',
        summary: 'An outside interruption or audience enters a private exchange, forcing characters to adjust.',
        instruction:
            'Bystanders, coworkers, or social obligations intersect a private conversation. Characters adapt their posture and phrasing for the room while the real undercurrent continues between them.'
    },
    ACCELERATED_PHYSICALITY: {
        id: 'ACCELERATED_PHYSICALITY',
        name: 'Accelerated Physicality',
        category: 'Environmental Mechanics',
        summary: 'Pacing quickens as physical movement and immediate action take center stage.',
        instruction:
            'Shift momentum into brisk physical action—hurrying, dodging, catching, building, or chasing—where concrete movement and clear spatial blocking produce immediate on-page results.'
    },
    QUIET_DOMESTICITY: {
        id: 'QUIET_DOMESTICITY',
        name: 'Quiet Domesticity',
        category: 'Environmental Mechanics',
        summary: 'Lived-in everyday routines—meals, errands, shared chores—providing warmth and grounded texture.',
        instruction:
            'Anchor the scene in unhurried, tactile everyday life: brewing tea, cooking, tidying, walking familiar streets, or tending a workspace so character bonds and subtle shifts unfold naturally.'
    }
};
