/**
 * @module domain/audio/voicePersonWords
 * The words a profile uses for what a voice depends on: what tells a man from a woman, what tells an
 * age, and what tells a manner of speaking. `voicePerson` reads a cast member with them.
 */

export const MALE_NOUN =
    '(?:step|grand|god|half-)?(?:father|brother|son)|dad|man|gentleman|boy|schoolboy|boyfriend|fiancé|fiance|bridegroom|lad|husband|widower|uncle|nephew|grandpa|granddad|king|prince|duke|earl|baron|lord|priest|monk|friar|waiter|actor|wizard|chairman|foreman|fisherman|policeman|doorman|barman|salesman|businessman|clergyman|nobleman|watchman|postman|milkman|craftsman|spokesman|councilman|congressman|alderman|huntsman|boatman|ferryman|coachman|cabman|footman|henchman|hangman|gunman|handyman|repairman|seaman|swordsman|tradesman|yeoman';
export const FEMALE_NOUN =
    '(?:step|grand|god|half-)?(?:mother|sister|daughter)|mum|mom|\\w*woman|lady|landlady|girl|schoolgirl|girlfriend|fiancée|fiancee|bride|lass|wife|widow|aunt|niece|grandma|granny|queen|princess|duchess|countess|baroness|matron|nun|abbess|maid|barmaid|housemaid|waitress|actress|hostess|seamstress|governess|midwife|priestess|sorceress|witch|heiress|headmistress|mistress';

export const MALE_TITLE = 'mr|sir|lord|father|brother|uncle|king|prince|duke|baron|don|señor|monsieur|herr';
export const FEMALE_TITLE =
    'mrs|ms|miss|lady|dame|sister|mother|aunt|auntie|queen|princess|duchess|baroness|madame|madam|mademoiselle|señora|señorita|frau|matron';

/** Men whose names end the way women's names mostly do. */
export const MEN_BY_NAME = new Set(
    'joshua luca ezra elisha noa nikita sasha ilya misha kostya vanya petya kolya mitya akira costa mustafa attila juda dana archie charlie freddie eddie willie robbie jamie ollie alfie bertie georgie ronnie donnie johnnie reggie louie ernie bernie arnie dougie frankie antoine blaine jermaine selwyn alwyn emlyn bryn gwyn'.split(
        ' '
    )
);
export const WOMAN_BY_ENDING = /(?:a|ie|yn|elle|ette|otte|ine|beth|anne|lise|issa|ise)$/;
export const WOMEN_BY_NAME = new Set(
    'agnes alice alison amy ann astrid autumn beatrice betty bridget brigid carmen carol charity chloe claire constance daisy daphne dawn dorothy doris dolores edith eileen ellen emily esther ethel evelyn faith fern florence frances gail gertrude gladys gloria grace gwen hannah harriet hazel heather helen hermione hilary holly hope ingrid irene iris isabel ivy jane janet janice jean jill joan joy joyce judith judy juliet june karen kate kathleen kay kim kitty lauren leah lily lucy mabel mae margaret marion mary maud maude maureen megan mercy meredith mildred millicent miriam molly muriel nancy naomi nell nicole olive opal patience pearl peggy penelope penny persephone phoebe phyllis polly poppy prudence rachel rosalind rose rosemary ruby ruth sally sarah scarlett sharon sheila shirley sibyl simone siobhan susan sybil sylvie tess tracy trudy ursula violet vivian wendy winifred yvonne zoe'.split(
        ' '
    )
);

/** People of a stated standing are taken to be neither young nor old. */
export const SETTLED =
    /\b(?:constable|chairman|chairwoman|chair|publican|landlord|landlady|clerk|officer|inspector|detective|sergeant|captain|commander|major|colonel|general|judge|magistrate|coroner|lawyer|solicitor|barrister|attorney|doctor|surgeon|professor|headmaster|headmistress|mayor|councill?or|alderman|minister|senator|governor|ambassador|vicar|priest|parson|pastor|bishop|abbot|abbess|warden|banker|merchant|shopkeeper|manager|director|foreman|overseer|boss|creditor|moneylender|matron|housekeeper|butler|blacksmith|mentor|veteran|widow|widower|mother|father|aunt|uncle|middle-aged|seasoned)\b/i;
export const OLD =
    /^old\b|\b(?:elderly|ancient|aged|pensioner|retired|wrinkled|white-haired|gr[ae]y-haired|grandfather|grandmother|grandpa|grandma|granddad|granny|gran|crone|patriarch|matriarch|old\s+(?:man|woman|lady|sailor|soldier|hand|friend\s+of\s+the\s+family)|(?:village|tribal|clan|church)\s+elder)\b/i;
export const SMALL_CHILD =
    /\bchild$|\b(?:toddler|(?:just|only|still)\s+a\s+kid|(?:little|small|young)\s+(?:boy|girl|lad|lass|kid))\b/im;
export const TEENAGER =
    /\b(?:teen|teenager|teenaged?|adolescent|youth|youngster|schoolboy|schoolgirl|high\s+school\s+(?:student|pupil|senior|junior)|(?:apprentice|errand|stable|cabin|paper|street|choir|altar)\s+(?:boy|girl|lad))\b/i;
export const YOUNG_ADULT =
    /\b(?:young|boy|girl|lad|lass|student|graduate|apprentice|trainee|novice|newlywed)\b/i;

export type Tempo = 'quick' | 'slow' | 'even';

export interface Manner {
    id: string;
    tempo: Tempo;
    /** How the lines are said. The first word is the one that another manner is joined to. */
    delivery: [string, string];
    pace: string;
    words: RegExp;
}

/** What a cold night, a warm coat or steady work say is nothing about the person. */
const ABOUT_THINGS =
    '(?!\\s+(?:water|night|day|morning|evening|weather|wind|rain|house|home|room|back\\s+room|street|supper|meal|dinner|food|tea|coat|bed|work|job|income|money|wages?|trade|place|life|corner|spot|town|village|bargain|cash|facts?|evidence|blood|storage|case|feet|hands?|fingers?|knife|blade|edge|eyes?|ears?|mind))';
const words = (pattern: string, plain = '') =>
    new RegExp(`\\b(?:(?:${pattern})\\b${plain ? `|(?:${plain})\\b${ABOUT_THINGS}` : ''})`, 'gi');

/** In the order that decides between two that are named equally often. */
export const MANNERS: Manner[] = [
    {
        id: 'spare',
        tempo: 'slow',
        delivery: ['reserved', 'plain'],
        pace: 'measured pace with pauses',
        words: words(
            'spare\\s+(?:of|with)\\s+(?:speech|words|his\\s+words|her\\s+words|their\\s+words)|(?:man|woman|person)\\s+of\\s+few\\s+words|few\\s+words|says\\s+little|speaks\\s+little|taciturn|laconic|reserved|reticent|soft-spoken|quietly|terse|close-mouthed|tight-lipped|guarded|secretive|introverted|withdrawn',
            'quiet|silent'
        )
    },
    {
        id: 'calm',
        tempo: 'slow',
        delivery: ['steady', 'calm'],
        pace: 'measured, unhurried pace',
        words: words(
            'patient(?!s)|patiently|calm|calmly|composed|unhurried|even-tempered|level-headed|placid|serene|unflappable|imperturbable|methodical|careful|cautious|thoughtful|contemplative|wise',
            'steady'
        )
    },
    {
        id: 'anxious',
        tempo: 'quick',
        delivery: ['anxious', 'tense'],
        pace: 'uneven, hurried pace',
        words: words(
            'anxious|anxiously|nervous|nervously|timid|fearful|worried|worries|jumpy|skittish|frightened|panicky|insecure|shy|awkward|fidgety|restless|paranoid'
        )
    },
    {
        id: 'talker',
        tempo: 'quick',
        delivery: ['playful', 'easy'],
        pace: 'quick, easy pace',
        words: words(
            '(?:ready|quick|glib|silver|clever)\\s+tongue|quick-tongued|silver-tongued|talkative|chatty|chatterbox|garrulous|fast-talking|jokes?|joker|joking|wit|witty|quick-witted|playful|playfully|cheeky|mischievous|flirtatious|charming|charmer|charm|easy-going|easygoing|irreverent|(?:make|makes)\\s+(?:him|her|them|people|everyone)\\s+laugh'
        )
    },
    {
        id: 'fiery',
        tempo: 'quick',
        delivery: ['direct', 'spirited'],
        pace: 'brisk, forward pace',
        words: words(
            'temper|hot-tempered|short-tempered|hot-headed|hotheaded|fiery|outspoken|blunt|bluntly|impulsive|impatient|impetuous|reckless|defiant|headstrong|rebellious|rebel|forthright|plain-spoken|quarrelsome|argumentative|combative|bold|daring|passionate|fierce|fiercely|saying\\s+a\\s+thing\\s+for\\s+winning|speaks\\s+(?:up|out|before)'
        )
    },
    {
        id: 'cold',
        tempo: 'slow',
        delivery: ['cool', 'exact'],
        pace: 'deliberate, even pace',
        words: words(
            'aloof|detached|clinical|calculating|calculated|condescends?|condescending|haughty|superior|arrogant|arrogance|pompous|imperious|precise|precisely|meticulous|fastidious|exacting|formal|unfeeling|unsentimental|impersonal|certainty|bureaucratic|procedural|as\\s+a\\s+matter\\s+of\\s+accounts',
            'cold|neat'
        )
    },
    {
        id: 'hard',
        tempo: 'even',
        delivery: ['hard', 'level'],
        pace: 'measured pace',
        words: words(
            'ruthless|ruthlessly|menacing|menace|cruel|cruelty|threatening|threatens|vengeful|vengeance|merciless|brutal|domineering|controlling|tyrannical|relentless|unyielding|uncompromising|intimidating|violent|will\\s+not\\s+give\\s+(?:time|way|an\\s+inch)|obsessive|obsessed'
        )
    },
    {
        id: 'dry',
        tempo: 'even',
        delivery: ['dry', 'biting'],
        pace: 'moderate pace',
        words: words(
            'scornful|scorn|sarcastic|sarcasm|sardonic|cynical|cynic|bitter|bitterly|bitterness|contemptuous|contempt|sneers?|sneering|mocking|caustic|acerbic|wry|deadpan|disdainful'
        )
    },
    {
        id: 'weary',
        tempo: 'slow',
        delivery: ['tired', 'flat'],
        pace: 'slow, flat pace',
        words: words(
            'weary|wearily|world-weary|tired|exhausted|jaded|resigned|resignation|incurious|bored|indifferent|apathetic|disillusioned|burnt?-out|burned-out|worn\\s+(?:out|down)'
        )
    },
    {
        id: 'grave',
        tempo: 'slow',
        delivery: ['grave', 'composed'],
        pace: 'slow, deliberate pace',
        words: words(
            'stern|sternly|stoic|stoical|stoicism|severe|solemn|solemnly|disciplined|serious|dutiful|dignified|austere|strict|authoritative|commanding|grim|pious|devout'
        )
    },
    {
        id: 'sad',
        tempo: 'slow',
        delivery: ['subdued', 'wistful'],
        pace: 'slow pace',
        words: words(
            'grieving|grief-stricken|melancholy|melancholic|mournful|sorrowful|lonely|loneliness|wistful|haunted|brooding|broken-hearted|heartbroken|gloomy'
        )
    },
    {
        id: 'warm',
        tempo: 'even',
        delivery: ['warm', 'reassuring'],
        pace: 'easy, moderate pace',
        words: words(
            'kind|kindly|kindness|kind-hearted|warm-hearted|big-hearted|good-natured|nurturing|motherly|fatherly|caring|tender|tenderly|affectionate|compassionate|compassion|generous|hospitable|gentle|gently|empathetic|sympathetic|soothing|healer',
            'warm'
        )
    },
    {
        id: 'bright',
        tempo: 'quick',
        delivery: ['bright', 'eager'],
        pace: 'light, quick pace',
        words: words(
            'cheerful|cheerfully|optimistic|optimist|sunny|bubbly|joyful|jolly|enthusiastic|enthusiasm|eager|eagerly|exuberant|excitable|energetic|lively|vivacious|upbeat|naive|naïve|idealistic|curious'
        )
    }
];
