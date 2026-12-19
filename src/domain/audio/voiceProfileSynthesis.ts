/**
 * @module domain/audio/voiceProfileSynthesis
 * Deterministic 7-dimension Studio Voice Design profile synthesis from character dossier,
 * stated age/gender lines, story genre, and cast-slot variety hashing.
 */

import {
    AGE_DETAIL_POOLS,
    CHARACTERISTIC_PAIRS,
    EMOTION_POOL,
    PACE_POOL,
    PITCH_POOLS,
    USE_CASE_POOL,
    type AgeCategory
} from './voiceProfilePools';
import { computeVoiceVarietyHash, isLegacyBoilerplateVoiceProfile } from './voiceProfileValidation';
import type { AudioStoryLike, VoiceCastMember } from './voiceProfileTypes';

/** Synthesizes a 7-dimension Studio Voice Design prompt from character dossier and story genre. */
export function synthesizeVoiceDesignProfile(
    charObj: VoiceCastMember | null | undefined,
    speakerName = '',
    storyContext: AudioStoryLike | null | undefined = null
): string {
    const nameStr = String(charObj?.name || speakerName || 'Character').trim();
    const genreText = [
        storyContext?.genre || (charObj as Record<string, unknown> | null)?.genre || '',
        storyContext?.tone || (charObj as Record<string, unknown> | null)?.tone || '',
        storyContext?.themes || '',
        storyContext?.concept || ''
    ].join(' ');

    if (!nameStr || nameStr.toLowerCase() === 'narrator') {
        if (/\b(horror|gothic|occult|supernatural|grimdark|eldritch)\b/i.test(genreText)) {
            return 'A middle-aged male voice, late forties, low-pitched with dark resonance and a slightly hoarse, magnetic timbre. Slow, deliberate pace with pauses and a serious, intense delivery. Suitable for atmospheric horror audiobook narration or suspenseful audio drama.';
        }
        if (/\b(noir|mystery|detective|crime|thriller|espionage|suspense)\b/i.test(genreText)) {
            return 'A middle-aged male voice, mid-forties, deep baritone with a smoky, gravelly texture and crisp articulation. Moderate, measured pace with a calm, observant delivery. Suitable for investigative journalism, mystery voice-over, or noir audiobook narration.';
        }
        if (/\b(romance|romantic|cozy|heartwarming)\b/i.test(genreText)) {
            return 'A young adult female voice, late twenties, medium pitch with a warm, mellow smoothness and subtle breathiness. Moderate pace, gentle and soothing delivery. Suitable for intimate romance audiobook narration or heartfelt dramatic voice-over.';
        }
        if (/\b(sci-fi|science\s+fiction|cyberpunk|space\s+opera|dystopian|futuristic)\b/i.test(genreText)) {
            return 'A middle-aged female voice, early forties, medium-low pitch with crisp, magnetic clarity and a rich undertone. Moderate, poised pace with a calm, serious delivery. Suitable for documentary broadcast, speculative fiction narration, or cinematic voice-over.';
        }
        if (/\b(fantasy|medieval|mythology|epic|historical)\b/i.test(genreText)) {
            return 'An elderly male voice, early sixties, deep baritone with rich, weathered resonance and a mellow warmth. Slow, deliberate pace with pauses and a calm, authoritative delivery. Suitable for historical chronicle narration or epic audiobook storytelling.';
        }
        if (/\b(comedy|satire|humorous|lighthearted)\b/i.test(genreText)) {
            return 'A young adult male voice, late twenties, medium-high pitch with a crisp, bright timbre and lively energy. Fast, nimble pace with a cheerful, witty delivery. Suitable for comedic podcast hosting, animated ad voice-over, or upbeat audiobook narration.';
        }
        return 'A middle-aged male voice, early forties, deep baritone with a rich, magnetic tone and smooth resonance. Moderate, deliberate pace with a calm, composed delivery. Suitable for literary audiobook narration or documentary broadcast.';
    }

    const primaryIdentityText = [
        nameStr,
        charObj?.gender || '',
        charObj?.age || '',
        charObj?.role || '',
        charObj?.archetype || '',
        charObj?.corner_role || ''
    ].join(' ');

    const rawCadenceText = !isLegacyBoilerplateVoiceProfile(charObj?.vocal_cadence)
        ? charObj?.vocal_cadence || ''
        : '';

    const traitsAndPsychologyText = [
        rawCadenceText,
        charObj?.core_flaw || '',
        charObj?.core_desire || '',
        charObj?.way_of_living || '',
        charObj?.why_it_makes_sense || '',
        charObj?.what_it_costs_them || '',
        charObj?.shared_outlook || '',
        charObj?.how_they_ended_up || '',
        charObj?.sceneEmotions || '',
        charObj?.sceneDialogueSample || '',
        charObj?.details?.history || '',
        String(charObj?.details?.deep_profile || charObj?.details?.sheet || '').slice(0, 600)
    ].join(' ');

    const combinedContext = `${primaryIdentityText} ${traitsAndPsychologyText}`;

    const castList = Array.isArray(storyContext?.cast)
        ? storyContext.cast
        : Array.isArray(storyContext?.characters)
          ? storyContext.characters
          : [];
    const castIdx = castList.findIndex(
        (c) => c && c.name && c.name.toLowerCase().trim() === nameStr.toLowerCase()
    );
    const charHash = computeVoiceVarietyHash(
        `${nameStr}::${charObj?.id || castIdx}::${charObj?.role || ''}::${charObj?.corner_role || ''}`
    );
    const slotOffset = castIdx >= 0 ? castIdx : charHash % 7;

    // A sheet or card may state these as labelled lines ("Age: 20", "Gender: Female") rather than
    // as fields. A stated line outranks anything guessed from the prose.
    const statedLines = `${String(charObj?.appearance || '')}\n${String(charObj?.details?.sheet || '')}\n${String(charObj?.details?.deep_profile || '')}`;
    const statedAge = statedLines.match(/^\s*age\s*:\s*(\d{1,3})\b/im);
    const statedGender = statedLines.match(/^\s*(?:gender|sex)\s*:\s*([a-z-]+)/im);
    const explicitGender = String(charObj?.gender || statedGender?.[1] || '')
        .toLowerCase()
        .trim();
    const femPronouns = (
        combinedContext.match(
            /\b(she|her|hers|herself|woman|female|girl|lady|matron|actress|widow|waitress|hostess|priestess|sorceress|witch|soprano|alto|contralto|mezzo|queen|princess|duchess)\b/gi
        ) || []
    ).length;
    const malePronouns = (
        combinedContext.match(
            /\b(he|him|his|himself|man|male|boy|lord|actor|waiter|barkeep|bartender|priest|monk|wizard|baritone|tenor|bass|king|prince|duke)\b/gi
        ) || []
    ).length;
    const neutralMarkers = (
        combinedContext.match(
            /\b(non-binary|nonbinary|androgynous|neutral\s+voice|they\/them|synthetic|ai\s+construct|android|droid)\b/gi
        ) || []
    ).length;

    let gender: 'male' | 'female' | 'neutral' = 'male';
    if (
        /\b(neutral|non-binary|nonbinary|androgynous)\b/i.test(explicitGender) ||
        (neutralMarkers > 0 && femPronouns === 0 && malePronouns === 0)
    ) {
        gender = 'neutral';
    } else if (/\b(female|woman|girl)\b/i.test(explicitGender)) {
        gender = 'female';
    } else if (/\b(male|man|boy)\b/i.test(explicitGender)) {
        gender = 'male';
    } else {
        const firstName = nameStr
            .replace(
                /^(?:Dr\.|Mr\.|Mrs\.|Ms\.|Miss|Capt\.|Captain|Det\.|Detective|Prof\.|Professor|Lord|Lady|Sir|Dame|Sister|Mother|Father|Brother|General|Colonel|Major|Lieutenant|Sergeant|Officer|Agent)\s+/i,
                ''
            )
            .split(/\s+/)[0]
            .toLowerCase();
        if (/^(?:mrs\.|ms\.|miss|lady|dame|sister|mother|queen|princess|duchess|madame|matron)\b/i.test(nameStr)) {
            gender = 'female';
        } else if (/^(?:mr\.|sir|lord|father|brother|king|prince|duke)\b/i.test(nameStr)) {
            gender = 'male';
        } else if (
            /(?:a|ia|na|ra|la|ie|yn|elle|ette|ine|beth|sara|maya|elena|claire|alice|lily|rose|grace|chloe|zoe|iris|vera|nora|hannah|rachel|leah|miriam|esther|ruth|carmen|helen|margaret|victoria|catherine|elizabeth|mary|jane|anne|juliet|ophelia|lyra|clara|aria)$/i.test(
                firstName
            )
        ) {
            gender = 'female';
        } else if (femPronouns > malePronouns) {
            gender = 'female';
        } else if (malePronouns > femPronouns) {
            gender = 'male';
        }
    }

    let ageCategory: AgeCategory = 'young adult';
    let explicitYears: number | null = null;

    const ageSource = `${charObj?.age || ''} ${primaryIdentityText} ${combinedContext}`;
    const explicitYearMatch =
        (charObj?.age ? String(charObj.age).match(/\b(\d{1,3})\b/) : null) ||
        statedAge ||
        ageSource.match(/\b(\d{1,2})(?:\s*-?\s*years?\s*-?\s*old)\b/i);
    if (explicitYearMatch) {
        explicitYears = parseInt(explicitYearMatch[1], 10);
    } else {
        const wordAgeMap: Record<string, number> = {
            five: 5,
            six: 6,
            seven: 7,
            eight: 8,
            nine: 9,
            ten: 10,
            eleven: 11,
            twelve: 12,
            thirteen: 13,
            fourteen: 14,
            fifteen: 15,
            sixteen: 16,
            seventeen: 17,
            eighteen: 18,
            nineteen: 19,
            twenty: 20,
            'twenty-two': 22,
            'twenty-five': 25,
            'twenty-eight': 28,
            thirty: 30,
            'thirty-five': 35,
            forty: 40,
            'forty-five': 45,
            fifty: 50,
            'fifty-two': 52,
            'fifty-five': 55,
            sixty: 60,
            'sixty-five': 65,
            seventy: 70
        };
        const wordAgeMatch = combinedContext.match(
            /\b(five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty(?:-[a-z]+)?|thirty(?:-[a-z]+)?|forty(?:-[a-z]+)?|fifty(?:-[a-z]+)?|sixty(?:-[a-z]+)?|seventy(?:-[a-z]+)?)-year-old\b/i
        );
        if (wordAgeMatch) {
            const key = wordAgeMatch[1].toLowerCase();
            explicitYears =
                wordAgeMap[key] ||
                (key.startsWith('twenty')
                    ? 25
                    : key.startsWith('thirty')
                      ? 34
                      : key.startsWith('forty')
                        ? 44
                        : key.startsWith('fifty')
                          ? 52
                          : key.startsWith('sixty')
                            ? 63
                            : 70);
        }
    }

    // "An only child", "as a child" and "since high school" describe a past or a family, not how
    // old the speaker is now.
    const ageWords = combinedContext
        .replace(/\b(?:only|eldest|oldest|youngest|middle|first|second|third)\s+(?:child|kid)\b/gi, ' ')
        .replace(/\b(?:as|was|were)\s+(?:a|an)\s+(?:young\s+|small\s+|little\s+)?(?:child|kid|teen|teenager)\b/gi, ' ')
        .replace(/\b(?:child|kid)\s+of\b|\b(?:his|her|their|my|own|with)\s+(?:child|kid)\b/gi, ' ')
        .replace(/\b(?:since|in|from|after|during|before|through|at)\s+(?:elementary|high)\s+school\b/gi, ' ');

    const hasAdultHonorific =
        /^(?:Dr\.|Doctor|Capt\.|Captain|Det\.|Detective|Prof\.|Professor|Lord|Lady|Sir|Dame|General|Colonel|Major|Inspector|Judge|Magistrate|Warden|Abbot|Bishop|Archbishop|Cardinal)\b/i.test(
            nameStr
        );
    const cornerRole = String(charObj?.corner_role || '').toUpperCase();

    if (explicitYears !== null) {
        if (explicitYears <= 12) ageCategory = 'child';
        else if (explicitYears <= 18) ageCategory = 'teenager';
        else if (explicitYears <= 35) ageCategory = 'young adult';
        else if (explicitYears <= 55) ageCategory = 'middle-aged';
        else ageCategory = 'elderly';
    } else if (
        /\b(elderly|ancient|grandfather|grandmother|grandpa|grandma|retired|wrinkled|grey-haired|gray-haired|crone|patriarch|matriarch|elder|sixties|seventies|eighties)\b/i.test(
            combinedContext
        )
    ) {
        ageCategory = 'elderly';
    } else if (
        /\b(middle-aged|mid-40s|mid-50s|forties|fifties|seasoned|veteran|commander|detective|mentor|blacksmith|general|colonel|professor|inspector)\b/i.test(
            combinedContext
        ) ||
        hasAdultHonorific ||
        cornerRole === 'THE_WARNING'
    ) {
        ageCategory = 'middle-aged';
    } else if (
        /\b(teen|teenager|adolescent|high\s+school|youth|youngster|apprentice\s+boy|apprentice\s+girl)\b/i.test(
            ageWords
        )
    ) {
        ageCategory = 'teenager';
    } else if (
        /\b(child|kid|little\s+boy|little\s+girl|elementary|young\s+child|orphan\s+child)\b/i.test(
            ageWords
        )
    ) {
        ageCategory = 'child';
    }

    const ageSubDetail =
        explicitYears !== null
            ? `${explicitYears} years old`
            : AGE_DETAIL_POOLS[ageCategory][(charHash + slotOffset) % AGE_DETAIL_POOLS[ageCategory].length];


    let pitchDesc: string;
    if (ageCategory === 'child') {
        const genderPool = PITCH_POOLS[gender] || PITCH_POOLS.neutral;
        const childPool = genderPool.child;
        pitchDesc = childPool[(charHash + slotOffset * 2) % childPool.length];
    } else if (gender !== 'female' && /\b(deep\s+baritone|baritone|bass)\b/i.test(combinedContext)) {
        pitchDesc = 'deep baritone';
    } else if (/\b(contralto|low-pitched|husky\s+low|deep\s+voice)\b/i.test(combinedContext)) {
        pitchDesc = gender === 'female' ? 'low contralto pitch' : 'deep low pitch';
    } else if (
        gender !== 'male' &&
        /\b(high-pitched\s+with\s+resonance|soprano|bright\s+high)\b/i.test(combinedContext)
    ) {
        pitchDesc = 'high-pitched with resonance';
    } else if (/\b(high-pitched|shrill|piercing|high\s+voice)\b/i.test(combinedContext)) {
        pitchDesc = gender === 'male' ? 'high tenor pitch' : 'high pitch';
    } else {
        const genderPool = PITCH_POOLS[gender] || PITCH_POOLS.neutral;
        const agePitchPool = genderPool[ageCategory] || genderPool['young adult'];
        pitchDesc = agePitchPool[(charHash + slotOffset * 2) % agePitchPool.length];
    }

    const isAdjectivalPitch = /^high-pitched\b/i.test(pitchDesc);
    const pitchNounPhrase = isAdjectivalPitch ? 'high pitch with resonance' : pitchDesc;

    let paceDesc: string;
    if (/\b(rapid-fire|fast-talking|chatterbox|hyperactive|frenetic|breathless)\b/i.test(combinedContext)) {
        paceDesc = 'rapid-fire pace';
    } else if (
        /\b(fast|brisk|quick|impulsive|rebel|scout|challenger|sharpshooter|rogue|witty)\b/i.test(
            combinedContext
        ) ||
        cornerRole === 'THE_CHALLENGER'
    ) {
        paceDesc = charHash % 2 === 0 ? 'fast, energetic pace' : 'brisk, rapid-fire pace';
    } else if (/\b(deliberate|pauses|careful|hesitant|cautious|guarded|calculating|strategist)\b/i.test(combinedContext)) {
        paceDesc = 'deliberate pace with pauses';
    } else if (
        /\b(slow|unhurried|languid|drawl|weathered|patient|healer|blacksmith|elder)\b/i.test(
            combinedContext
        ) ||
        cornerRole === 'THE_WARNING'
    ) {
        paceDesc = charHash % 2 === 0 ? 'slow, unhurried pace' : 'deliberate pace with pauses';
    } else {
        paceDesc = PACE_POOL[(charHash + slotOffset * 3) % PACE_POOL.length];
    }

    let emotionDesc: string;
    if (/\b(intense|fierce|obsessive|relentless|vengeful|grim|defiant|warning)\b/i.test(combinedContext) || cornerRole === 'THE_WARNING') {
        emotionDesc = charHash % 2 === 0 ? 'intense and serious' : 'serious and unyielding';
    } else if (
        /\b(lively|rebel|challenger|bold|daring|audacious|playful|fiery|spirited|sarcastic)\b/i.test(
            combinedContext
        ) ||
        cornerRole === 'THE_CHALLENGER'
    ) {
        emotionDesc = charHash % 2 === 0 ? 'lively and spirited' : 'cheerful and audacious';
    } else if (
        /\b(soothing|healer|comforter|sanctuary|nurturing|peaceful)\b/i.test(combinedContext) ||
        cornerRole === 'THE_COMFORTER'
    ) {
        emotionDesc = charHash % 2 === 0 ? 'gentle and soothing' : 'calm and reassuring';
    } else if (/\b(cheerful|optimistic|sunny|bubbly|upbeat|joyful)\b/i.test(combinedContext)) {
        emotionDesc = 'cheerful and warm';
    } else if (/\b(serious|stoic|stern|grave|severe|disciplined)\b/i.test(combinedContext)) {
        emotionDesc = 'serious and composed';
    } else if (/\b(nervous|anxious|timid|skittish|guarded|apprentice)\b/i.test(combinedContext)) {
        const guardedEmotions = [
            'serious and watchful',
            'calm yet guarded',
            'gentle and earnest',
            'intense and focused'
        ];
        emotionDesc = guardedEmotions[(charHash + slotOffset) % guardedEmotions.length];
    } else {
        emotionDesc = EMOTION_POOL[(charHash + slotOffset * 5) % EMOTION_POOL.length];
    }

    let characteristicsDesc: string;
    if (/\b(gravelly|raspy|hoarse|rough|scarred|veteran|blacksmith|brawler|mercenary)\b/i.test(combinedContext)) {
        characteristicsDesc =
            charHash % 2 === 0
                ? 'gravelly and weathered with a hoarse, rich undertone'
                : 'raspy and rugged with a deep, magnetic presence';
    } else if (/\b(crisp|sharp|precise|scholar|mage|detective|commander|aristocrat|scout)\b/i.test(combinedContext)) {
        const crispOptions = [
            'crisp and incisive with a magnetic clarity',
            'crisp and articulate with a slight breathiness',
            'magnetic and sharp with a rich, focused timbre'
        ];
        characteristicsDesc = crispOptions[(charHash + slotOffset * 2) % crispOptions.length];
    } else if (/\b(sweet|healer|innocent|comforter|sanctuary)\b/i.test(combinedContext)) {
        const sweetOptions = [
            'mellow and sweet with a soothing, breathy warmth',
            'warm and smooth with a slight breathiness',
            'sweet and clear with a soft, mellow timbre'
        ];
        characteristicsDesc = sweetOptions[(charHash + slotOffset * 2) % sweetOptions.length];
    } else {
        characteristicsDesc = CHARACTERISTIC_PAIRS[(charHash + slotOffset * 7) % CHARACTERISTIC_PAIRS.length];
    }

    let useCaseDesc: string;
    if (/\b(soothing|gentle|sweet|mellow|healer|comforter)\b/i.test(emotionDesc + ' ' + characteristicsDesc)) {
        useCaseDesc =
            charHash % 2 === 0
                ? 'guided meditation or audiobook narration'
                : 'intimate audiobook narration or soothing voice-over';
    } else if (/\b(lively|cheerful|fast|rapid-fire|brisk)\b/i.test(emotionDesc + ' ' + paceDesc)) {
        useCaseDesc =
            charHash % 2 === 0
                ? 'lively ad voice-over or fast-paced audio drama'
                : 'upbeat news broadcast, commercial voice-over, or dynamic audiobook dialogue';
    } else if (
        /\b(gravelly|raspy|hoarse|deep baritone|intense)\b/i.test(
            characteristicsDesc + ' ' + pitchDesc + ' ' + emotionDesc
        )
    ) {
        useCaseDesc =
            charHash % 2 === 0
                ? 'gritty dramatic monologue, cinematic trailer voice-over, or dark audiobook narration'
                : 'character-driven audio drama performance or documentary narration';
    } else if (/\b(crisp|serious|deliberate)\b/i.test(characteristicsDesc + ' ' + emotionDesc + ' ' + paceDesc)) {
        useCaseDesc =
            charHash % 2 === 0
                ? 'news broadcast, investigative documentary, or dramatic audiobook narration'
                : 'precision voice-over, literary audiobook narration, or tense audio drama';
    } else {
        useCaseDesc = USE_CASE_POOL[(charHash + slotOffset * 11) % USE_CASE_POOL.length];
    }

    const leadArticle = /^[aeiou]/i.test(ageCategory) ? 'An' : 'A';
    const emotionArticle = /^[aeiou]/i.test(emotionDesc) ? 'an' : 'a';
    const templateVariant = (charHash + slotOffset) % 4;

    if (templateVariant === 0) {
        return `${leadArticle} ${ageCategory} ${gender} voice, ${ageSubDetail}, ${pitchDesc} and ${characteristicsDesc}. ${paceDesc.charAt(0).toUpperCase() + paceDesc.slice(1)}, ${emotionDesc} delivery. Suitable for ${useCaseDesc}.`;
    } else if (templateVariant === 1) {
        return `${leadArticle} ${ageCategory} ${gender} voice, ${ageSubDetail}, ${characteristicsDesc} in a ${pitchNounPhrase}. ${paceDesc.charAt(0).toUpperCase() + paceDesc.slice(1)}, ${emotionDesc} delivery. Suitable for ${useCaseDesc}.`;
    } else if (templateVariant === 2) {
        return `${leadArticle} ${ageCategory} ${gender} voice (${ageSubDetail}) with a ${pitchNounPhrase}, ${characteristicsDesc}. ${emotionDesc.charAt(0).toUpperCase() + emotionDesc.slice(1)} delivery at a ${paceDesc}. Suitable for ${useCaseDesc}.`;
    }
    return `${leadArticle} ${ageCategory} ${gender} voice, ${ageSubDetail}, featuring a ${pitchNounPhrase} that is ${characteristicsDesc}. ${paceDesc.charAt(0).toUpperCase() + paceDesc.slice(1)} with ${emotionArticle} ${emotionDesc} delivery, suitable for ${useCaseDesc}.`;
}

/** Validates whether a candidate filesystem path is an absolute local/Unix reference WAV path. */
