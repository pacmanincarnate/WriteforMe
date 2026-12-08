/**
 * @module domain/slop/slopPhraseRegistry
 * Built-in AI-slop prose style, cliché, assistant-voice, and clinical/mastermind categories.
 */

import type { SlopCategory } from '@/types';

export const SLOP_PROSE_STYLE_CATEGORIES: SlopCategory[] = [
        {
            id: "register",
            group: "prose_style",
            title: "Register-inflation words",
            severity: "flag",
            match: "word",
            note: "Scrutinize. Keep only where the mouth or moment earns it.",
            items: [
                "delve", "delves", "delving", "tapestry", "myriad", "plethora",
                "palpable", "paradigm", "multifaceted", "nuanced", "pivotal",
                "resonate", "resonated", "resonates", "foster", "leverage",
                "facilitate", "paramount", "juxtaposition", "dichotomy", "trajectory",
                "epitome", "catalyst", "culminate", "culminated", "underscore",
                "underscores", "bolster", "navigate", "navigated", "navigating",
                "landscape", "realm", "robust", "seamless", "holistic",
                "ever-changing", "ever-evolving", "ever-present", "testament",
                "symphony", "kaleidoscope", "labyrinthine", "liminal", "ineffable",
                "inexorable", "indelible", "unspoken", "enigmatic", "ethereal",
                "otherworldly", "juxtaposed", "interplay", "intricate", "intricacies",
                "embark", "embarked", "unwavering", "meticulous", "meticulously",
                "bustling", "vibrant", "nestled", "boasts", "beacon", "crucible",
                "ledger", "arithmetic", "architecture", "calculus"
            ]
        },
        {
            id: "intensifiers",
            group: "prose_style",
            title: "Lazy intensifiers",
            severity: "flag",
            match: "word",
            note: "",
            items: [
                "utterly", "fundamentally", "inherently", "irrevocably", "profoundly",
                "profound", "visceral", "tangible", "undeniably", "unmistakably",
                "impossibly", "achingly", "devastatingly", "breathtakingly",
                "indescribable", "incredibly", "truly"
            ]
        },
        {
            id: "cognition_tics",
            group: "prose_style",
            title: "Cognition-as-tic verbs",
            severity: "flag",
            match: "phrase",
            note: "",
            items: [
                "clocked it", "clocked the", "filed it away", "filed that away",
                "logged it", "logged the", "catalogued", "cataloged", "she noted",
                "he noted", "they noted", "registered the", "processed the",
                "computed", "calculated", "has opinions", "had opinions",
                "did the math", "ran the numbers"
            ]
        },
        {
            id: "emotional_shorthand",
            group: "prose_style",
            title: "Emotional shorthand",
            severity: "flag",
            match: "phrase",
            note: "",
            items: [
                "a mix of", "a mixture of", "something between", "somewhere between",
                "couldn't quite name", "could not quite name",
                "didn't have a word for", "didn't have a name for",
                "couldn't put into words", "a cocktail of", "a flicker of",
                "a flash of", "a wave of", "a pang of", "a surge of", "a rush of",
                "a jolt of", "a ghost of a smile", "a hint of a smile", "the ghost of"
            ]
        },
        {
            id: "stock_intimacy",
            group: "prose_style",
            title: "Stock romance and intimacy",
            severity: "flag",
            match: "phrase",
            note: "Phrase match. Some (core, needy, mine) are only slop in context: check the line.",
            items: [
                "shivers down", "shiver down", "shiver ran", "breath hitched",
                "breath hitching", "breath caught", "breath catching",
                "electricity coursing", "electricity shot", "sparks shot",
                "pulse quickened", "pulse quickening", "heart hammered",
                "heart hammering", "heart pounded", "heart skipped a beat",
                "blood sang", "blood singing", "made her blood sing",
                "made his blood sing", "heat pooled", "heat pooling",
                "pooled low in her belly", "stomach flipped", "stomach flipping",
                "butterflies in her stomach",
                "a breath she didn't know she was holding",
                "a breath he didn't know he was holding",
                "eyes darkened", "eyes darkening", "darkened with desire",
                "molten", "ministrations", "core", "orbs", "his length", "her folds",
                "claimed her mouth", "swallowed her moan", "growled against",
                "mine,", "you're mine", "say it again", "good girl", "needy",
                "wrecked", "ruined for anyone else", "sandalwood",
                "something uniquely him", "something distinctly him",
                "pressed a kiss to", "tucked a strand of hair", "a lock of hair",
                "bit her lip", "worried her lip", "worrying her bottom lip",
                "her lower lip between her teeth"
            ]
        },
        {
            id: "filler",
            group: "prose_style",
            title: "Filler constructions",
            severity: "flag",
            match: "phrase",
            note: "",
            items: [
                "there was something about", "part of him knew", "part of her knew",
                "part of them knew", "some part of", "the truth was",
                "the reality was", "if she was being honest",
                "if he was being honest", "if she were being honest",
                "if he were being honest", "if they were being honest",
                "it's important to note", "when it comes to", "at the end of the day",
                "in a way that", "the kind of", "the sort of", "in that moment",
                "for a long moment", "for what felt like",
                "what felt like an eternity", "time seemed to slow", "it was as if",
                "it felt like", "as though the world"
            ]
        },
        {
            id: "scene_closers",
            group: "prose_style",
            title: "Scene-closing tells",
            severity: "flag",
            match: "phrase",
            note: "Strongest flag. Check the last two sentences of every scene.",
            items: [
                "and somehow that was enough", "and that was enough",
                "and that was all that mattered", "and for the first time",
                "and just like that", "everything else faded",
                "the rest of the world", "the world fell away", "and she realized",
                "and he realized", "in that moment, she understood",
                "in that moment, he understood", "maybe that was okay",
                "maybe, just maybe", "for now, that was enough",
                "something had shifted", "something shifted",
                "nothing would ever be the same", "it was a start",
                "and she let herself", "and he let himself"
            ]
        },
        {
            id: "performed_emotion",
            group: "prose_style",
            title: "Performed-emotion tells",
            severity: "flag",
            match: "phrase",
            note: "",
            items: [
                "a real smile", "a genuine smile", "a genuine laugh", "a real laugh",
                "laughed a real laugh", "smiled for real",
                "a smile that reached her eyes", "a smile that reached his eyes",
                "didn't reach her eyes", "didn't reach his eyes",
                "the first honest thing", "something unguarded", "unguarded",
                "the first real", "for real this time"
            ]
        },
        {
            id: "dialogue_tics",
            group: "prose_style",
            title: "Dialogue and beat tics",
            severity: "flag",
            match: "phrase",
            note: "",
            items: [
                "smirked", "a smirk", "chuckled darkly", "chuckled", "a low chuckle",
                "voice barely above a whisper", "barely above a whisper",
                "his voice low", "her voice low", "gravelly", "husky", "rasped",
                "murmured", "purred", "growled", "a beat", "beat.",
                "let the silence stretch", "the silence stretched", "the words hung",
                "hung in the air", "the air was thick", "the air crackled",
                "jaw tightened", "jaw clenched", "a muscle ticked",
                "muscle in his jaw", "padded", "raked a hand",
                "ran a hand through his hair", "pinched the bridge of",
                "let out a breath", "exhaled slowly", "a mischievous glint",
                "eyes twinkling", "something dangerous in his eyes",
                "something flickered"
            ]
        },
        {
            id: "sensory_stock",
            group: "prose_style",
            title: "Stock sensory details",
            severity: "flag",
            match: "phrase",
            note: "",
            items: [
                "ozone", "petrichor", "copper tang", "coppery", "metallic tang",
                "tasted of iron", "the scent of rain", "smelled of rain",
                "old books", "leather and", "vanilla and", "pine and",
                "a symphony of", "a dance of", "danced across", "tendrils",
                "tendril", "cascade", "cascaded", "shards of"
            ]
        },
        {
            id: "fantasy_stock",
            group: "prose_style",
            title: "Fantasy and romantasy stock",
            severity: "flag",
            match: "phrase",
            note: "Genre staples, not bans. Flag only when they arrive generic.",
            items: [
                "the veil", "beyond the veil", "ancient power", "ancient evil",
                "the prophecy", "the chosen one", "fated mate", "fated mates",
                "the bond", "the mate bond", "shadows danced", "shadows coiled",
                "shadows writhed", "magic thrummed", "power thrummed", "thrummed",
                "hummed with power", "crackled with power", "the ancient ones",
                "old magic", "wild magic", "blood magic", "the darkness within",
                "his darkness", "her light", "a crown of", "the throne",
                "the High Lord", "the Fae", "the Court of"
            ]
        },
        {
            id: "assistant_voice",
            group: "prose_style",
            title: "Assistant and service-desk voice",
            severity: "hard",
            match: "phrase",
            note: "Hard ban in fiction narration. Conversational items ignore quoted character dialogue.",
            items: [
                "Great question", "I hope this helps", "Feel free to", "Certainly!",
                "Absolutely!", "Of course!", "As an AI", "I'd be happy to",
                "Let me know if", "It's worth noting", "Here's the thing",
                "Let's dive in", "dive into", "In conclusion", "In summary",
                "To summarize", "Ultimately,", "Remember,", "Moreover,",
                "Furthermore,", "Additionally,", "Importantly,", "Notably,"
            ]
        },
        {
            id: "wiki_significance",
            group: "prose_style",
            title: "Puffed-up significance (Wikipedia: Signs of AI writing)",
            severity: "flag",
            match: "phrase",
            note: "Says a thing matters instead of showing what it is.",
            items: [
                "stands as", "serves as", "functions as", "a crucial role",
                "a vital role", "a key role", "a significant role", "a pivotal moment",
                "deeply rooted", "enduring legacy", "lasting legacy", "lasting impact",
                "setting the stage for", "set the stage for", "marks a shift",
                "marked a shift", "represents a shift", "focal point",
                "a broader movement", "reflects broader"
            ]
        },
        {
            id: "wiki_vocabulary",
            group: "prose_style",
            title: "AI vocabulary (Wikipedia: Signs of AI writing)",
            severity: "flag",
            match: "word",
            note: "Words studies found models overuse; one means little, several together mean a lot.",
            items: [
                "showcase", "showcases", "showcased", "showcasing", "highlighting",
                "emphasize", "emphasizes", "emphasizing", "enhance", "enhances",
                "enhanced", "enhancing", "garner", "garners", "garnered", "bolstered",
                "crucial", "fostering", "fostered", "cultivating",
                "encompassing", "align with", "aligns with", "aligned with",
                "valuable insights"
            ]
        },
        {
            id: "wiki_chatbot",
            group: "prose_style",
            title: "Chatbot talking to its user (Wikipedia: Signs of AI writing)",
            severity: "hard",
            match: "phrase",
            note: "The model talking to whoever asked, left in the prose.",
            items: [
                "You're absolutely right", "You are absolutely right",
                "Would you like me to", "Is there anything else I can",
                "as of my last update", "as of my last knowledge update",
                "as of my last training update", "my knowledge cutoff",
                "as a large language model", "as a language model"
            ]
        },
        {
            id: "ellipsis_clinical_mastermind",
            group: "prose_style",
            title: "Clinical, mastermind & somatic clichés (EllipsisProse)",
            severity: "flag",
            match: "phrase",
            note: "Built-in EllipsisProse anti-clinical, mastermind, and somatic cliché triggers.",
            items: [
                "sternum", "cold sweat", "gasping for air", "whispered secrets",
                "not only, but also", "in the heart of", "breath hitch",
                "hitched breath", "hitching breath", "hitch in her breath",
                "hitch in his breath", "hitch in their breath",
                "hitch in my breath", "testing a hypothesis", "ran an experiment",
                "three steps ahead", "puppet master", "pawns on a board",
                "clinical detachment", "clinical precision", "micro-expression",
                "micro-expressions", "couldn't help but", "a testament to",
                "blood ran cold", "palpable tension", "unspoken understanding",
                "little did they know"
            ]
        },
        {
            id: "custom_user",
            group: "custom",
            title: "Custom User Rules",
            severity: "flag",
            match: "phrase",
            note: "User-defined words and phrases (defaults to flag; switch to Hard if you want every hit rewritten).",
            items: []
        }
];
