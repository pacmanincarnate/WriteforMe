/**
 * @module config/premiseTaxonomy
 * Genre, sub-genre, theme, mood, POV/tense, and guided-affinity taxonomy for Story Ideas.
 */

export const STORY_IDEAS_TITLE = 'Story Ideas';

export type PremiseGenreName =
    | 'Fantasy'
    | 'Science Fiction'
    | 'Horror'
    | 'Mystery'
    | 'Thriller'
    | 'Crime'
    | 'Romance'
    | 'Erotica'
    | 'Action & Adventure'
    | 'Historical'
    | 'Literary'
    | 'Comedy'
    | 'Western'
    | 'War & Military';

export type PremiseThemeGroup =
    | 'Family & home'
    | 'Growing up & identity'
    | 'Love & connection'
    | 'Power & society'
    | 'Morality'
    | 'Mortality & mind'
    | 'Wonder & world'
    | 'Everyday life'
    | 'Adventure & conflict';

export const PREMISE_GENRES: readonly (readonly [PremiseGenreName, string])[] = [
    [
        'Fantasy',
        "Epic Fantasy|High Fantasy|Sword & Sorcery|Urban Fantasy|Dark Fantasy|Grimdark|Cozy Fantasy|Portal Fantasy|Fairy Tale Retelling|Mythic Fantasy|Romantasy|Gaslamp Fantasy|Flintlock Fantasy|Progression Fantasy|Cultivation|LitRPG|GameLit|Low Fantasy|Heroic Fantasy|Arthurian|Wuxia|Xianxia|Isekai|Court Intrigue Fantasy|Fae Fantasy|Dragon Fantasy|Silkpunk|Desert Fantasy|Nautical Fantasy|Academy Fantasy|Military Fantasy|Fantasy of Manners|Hopepunk|Noblebright|Dungeon Core|Monster Tamer|Gods & Godlings|Assassin Fantasy|Thieves' Guild Fantasy|Bardic Fantasy|Prehistoric Fantasy|Celtic Fantasy|Norse Fantasy|Persian-Inspired Fantasy|Afro-Fantasy|Slavic Fantasy|Witch Fantasy|Necromancer Fantasy|Quest Fantasy|Dying Earth|Science Fantasy|Animal Fantasy|Witches|Fae|Supernatural Academy|Hidden World|Familiars|Greek Myth Retelling|Norse Myth Retelling|Egyptian Myth|Celtic Myth|Slavic Folklore|Japanese Folklore|Chinese Mythology|Korean Folklore|Hindu Epic|Mesoamerican Myth|West African Folklore|Caribbean Folklore|Polynesian Myth|Arabian Nights|Persian Epic|Arthurian Legend|Robin Hood Legend|Fairy Tale|Dark Fairy Tale|Trickster Tale|Creation Myth|Underworld Journey|Gods Among Us|Demigod Story|Urban Legend Retelling|Appalachian Folklore|Baltic Folklore|Filipino Folklore|Aboriginal Dreaming-Inspired|Inuit-Inspired Legend|Sami-Inspired Legend|Talking Animals|Mythpunk"
    ],
    [
        'Science Fiction',
        'Space Opera|Hard SF|Soft SF|Cyberpunk|Post-Cyberpunk|Biopunk|Solarpunk|Steampunk|Dieselpunk|Atompunk|Nanopunk|Military SF|Time Travel|First Contact|Alien Invasion|Alternate History|Climate Fiction|Generation Ship|Planetary Romance|Space Western|Mecha|AI & Robots|Uplift|Colonization|Terraforming|Social SF|Afrofuturism|Indigenous Futurism|Space Exploration|Galactic Empire|Lost Colony|Parallel Worlds|Multiverse|Simulated Reality|Transhumanism|Mind Upload|Cloning|Genetic Engineering|Virtual Reality|Near-Future|Far-Future|Hive Mind|Sentient Ship|Asteroid Mining|Lunar Colony|Mars Colony|Deep-Sea SF|Kaiju|Sci-Fi Noir|Slipstream|Mundane SF|Space Station|Interstellar War|Post-Singularity|Cozy SF|Retro-Futurism|Ark Ship|Sci-Fi Horror|Mecha War|Totalitarian State|Surveillance State|Post-Apocalyptic|Nuclear Aftermath|Pandemic Aftermath|Climate Collapse|Corporate Dystopia|Theocratic Dystopia|Utopia Gone Wrong|Drowned World|Prepper Story|Time Loop|Dystopian|Post-Apocalyptic Wasteland'
    ],
    [
        'Horror',
        'Paranormal Horror|Slasher|Monster Horror|Cosmic Horror|Lovecraftian|Body Horror|Psychological Horror|Folk Horror|Gothic Horror|Southern Gothic|Haunted House|Zombie|Vampire|Werewolf|Survival Horror|Occult Horror|Demonic Possession|Creature Feature|Found Footage|Epistolary Horror|Splatterpunk|Quiet Horror|Eco-Horror|Techno-Horror|Religious Horror|Small-Town Horror|Analog Horror|Comedic Horror|Cult Horror|Witchcraft Horror|Ghost Story|Weird Horror|Extreme Horror|Medical Horror|Home Invasion|Backwoods Horror|Isolation Horror|Arctic Horror|Maritime Horror|Space Horror|Dream Horror|Doppelganger Horror|Doll & Puppet Horror|Child-in-Peril Horror|Haunted Object|Urban Legend|Cryptid Horror|Parasite Horror|Apocalyptic Horror|Liminal Space Horror|Corporate Horror|Historical Horror|Camp Horror|Holiday Horror|Rural Horror|Insect Horror|Grief Horror|Fairy Horror|Mythic Horror|Psychics|Mediums|Shifters|Demons|Angels|Reapers & Death|Necromancy|Haunted Towns|Paranormal Investigators|Monster Hunters|Cursed Bloodline|Reincarnation|Astral Projection|Time Slips|Poltergeists|Cryptids|Djinn|Kitsune|Selkies|Sirens|Gargoyles|Golems|Exorcist|Spiritualist|Seance|Banshees|Changelings|Skinwalkers|Wendigo|UFO & Abduction|Superhero Horror'
    ],
    [
        'Mystery',
        'Cozy Mystery|Whodunit|Locked Room|Police Procedural|Hardboiled Detective|Amateur Sleuth|Historical Mystery|Paranormal Mystery|Legal Mystery|Medical Mystery|Golden Age Puzzle|Inverted Mystery|Cold Case|Culinary Cozy|Forensic Mystery|Private Eye|Country House Mystery|Village Mystery|Craft Cozy|Pet Cozy|Bookshop Mystery|Witch Cozy|Academic Mystery|Art World Mystery|Island Mystery|Cruise Ship Mystery|Puzzle Box Mystery|Missing Person|Disappearance|Detective Duo|Kid Detective|Elderly Sleuth|Journalist Sleuth|Clergy Sleuth|Nordic Mystery|Tartan Mystery|Archaeological Mystery|Theatrical Mystery|Treasure Mystery|Impossible Crime|Murder Club|Fair-Play Mystery|Small-Town Secrets|Genealogy Mystery|Paranormal Cozy|Paranormal Procedural'
    ],
    [
        'Thriller',
        'Psychological Thriller|Political Thriller|Spy Thriller|Espionage|Techno-Thriller|Legal Thriller|Medical Thriller|Domestic Thriller|Conspiracy Thriller|Action Thriller|Eco-Thriller|Serial Killer Thriller|Survival Thriller|Military Thriller|Financial Thriller|Disaster Thriller|Pandemic Thriller|Cyber Thriller|Religious Thriller|Supernatural Thriller|Erotic Thriller|Heist Thriller|Kidnapping Thriller|Hostage Thriller|Assassination Thriller|Chase Thriller|Wrong-Man Thriller|Stalker Thriller|Revenge Thriller|Bio-Thriller|Archaeological Thriller|Academic Thriller|Corporate Thriller|Journalist Thriller|Cult Thriller|Gaslighting Thriller|Cat-and-Mouse|Ticking Clock|Paranoid Thriller|Nautical Thriller|Arctic Thriller|Mountain Thriller|Road Thriller|Vacation Gone Wrong|Nanny Thriller|Wedding Thriller|Unreliable Narrator Thriller'
    ],
    [
        'Crime',
        'Noir|Neo-Noir|Heist|Caper|Organized Crime|Mafia|True-Crime Style|Gangster|Con Artist|Grifter|Prison|Cartel|Vigilante|Courtroom Drama|Rural Noir|Country Noir|Nordic Noir|Tartan Noir|Sun-Soaked Noir|Hitman|Getaway Driver|Bank Robbery|Art Theft|Smuggling|Bootlegging|Yakuza|Triad|Bratva|Street Crime|Drug Trade|Corrupt Cop|Undercover|Crime Family Saga|Lovers on the Run|Revenge Crime|Bounty Hunter|Fixer|Dirty Money|Fraud & White-Collar|Kidnap Plot|Small-Time Crooks|Crime Comedy|Femme Fatale|Gentleman Thief|Cold-Blooded Antihero|Robin Hood Outlaw|Jailbreak|Witness Protection|Superhero Noir|Weird Noir'
    ],
    [
        'Romance',
        "Contemporary Romance|Historical Romance|Regency Romance|Victorian Romance|Paranormal Romance|Romantic Comedy|Romantic Suspense|Dark Romance|Sports Romance|Hockey Romance|Small-Town Romance|Billionaire Romance|Second Chance Romance|Enemies to Lovers|Friends to Lovers|Fake Dating|Marriage of Convenience|Forced Proximity|Grumpy/Sunshine|Fantasy Romance|Sci-Fi Romance|Alien Romance|Queer Romance|Sapphic Romance|M/M Romance|Workplace Romance|Royal Romance|Holiday Romance|Mafia Romance|Cowboy Romance|Inspirational Romance|Why Choose|Monster Romance|Time-Travel Romance|Military Romance|Gothic Romance|Rock Star Romance|Celebrity Romance|Bodyguard Romance|Single Parent Romance|Age-Gap Romance|Slow Burn|Opposites Attract|Forbidden Romance|Arranged Marriage|Secret Baby|Amnesia Romance|Road Trip Romance|Office Rivals|Academic Rivals|Vacation Fling|Brother's Best Friend|Bully Romance|Shifter Romance|Vampire Romance|Fae Romance|Pirate Romance|Highlander Romance|Western Romance|Medical Romance|Chef Romance|Firefighter Romance|Cozy Romance|Epistolary Romance|Mail-Order Bride|Rivals to Lovers|Ghost Romance|Superhero Romance"
    ],
    [
        'Erotica',
        'Erotic Romance|Kink & BDSM|Monster Erotica|Paranormal Erotica|Sci-Fi Erotica|Historical Erotica|Polyamory|Ménage|Queer Erotica|Sapphic Erotica|M/M Erotica|Omegaverse|Shifter Erotica|Dark Erotica|Billionaire Erotica|Fantasy Erotica|Vampire Erotica|Alien Erotica|Fae Erotica|Tentacle Erotica|Dom/Sub Dynamics|Power Exchange|Voyeurism|Exhibitionism|Erotic Horror|Erotic Comedy|Office Erotica|Vacation Erotica|Masquerade Erotica|Hotwife & Swinging|Femdom|Praise Kink|Size Difference|Pirate Erotica|Mafia Erotica|Romantasy Spice|Erotic Fairy Tale|Demon Erotica|Robot & AI Erotica|Sensual Slow Burn'
    ],
    [
        'Action & Adventure',
        'Treasure Hunt|Survival Adventure|Swashbuckler|Pirate Adventure|Military Action|Martial Arts|Lost World|Jungle Adventure|Disaster Adventure|Chase|Mercenary|Expedition|Sea Adventure|Pulp Adventure|Quest|Heist Adventure|Archaeological Adventure|Mountain Climbing|Polar Expedition|Desert Adventure|Safari|Space Adventure|Island Castaway|Road Adventure|Prison Escape|Rescue Mission|Bounty Hunt|Spy Adventure|Tournament|Gladiator|Samurai|Ninja|Cowboy Adventure|Underground Adventure|Cave Exploration|Airship Adventure|Race Against Time|Smuggler Run|Commando Raid|Bodyguard Action|Vigilante Action|Revenge Action|Kung Fu|Monster Hunting|Wilderness Trek|Underwater Adventure|River Journey|Globe-Trotting|Classic Superhero|Superhero Origin|Antihero|Supervillain POV|Superhero Team|Sidekick Story|Street-Level Vigilante|Cosmic Superhero|Powered Teens|Superhero Academy|Retired Hero|Hero Registry|Henchman Story|Superhero Procedural|Magic-Based Heroes|Tech-Based Heroes|Mutant Underground|Legacy Hero|Superhero Family'
    ],
    [
        'Historical',
        'Ancient Egypt|Ancient Greece|Ancient Rome|Mesopotamia|Medieval|Crusades|Renaissance|Tudor|Elizabethan|Stuart|Georgian|Regency|Victorian|Edwardian|Gilded Age|Belle Époque|Roaring Twenties|Great Depression|World War I|World War II|Cold War|1950s Americana|1960s Counterculture|1970s|1980s|Feudal Japan|Edo Period|Imperial China|Tang Dynasty|Mughal India|Ottoman Empire|Byzantine|Viking Age|Anglo-Saxon|Biblical|Colonial America|American Revolution|French Revolution|American Civil War|Napoleonic|Prehistoric|Bronze Age|Aztec Empire|Maya|Inca Empire|Mali Empire|Age of Sail|Golden Age of Piracy|Wild West Era|Industrial Revolution|Prohibition|Harlem Renaissance|Civil Rights Era|Weimar Berlin|Partition|Meiji Restoration|Russian Revolution|Spanish Civil War|Medieval Islamic World|Historical Saga|Biographical Fiction|Plague Years|Salem & Witch Trials|Highland Clearances|Klondike Gold Rush'
    ],
    [
        'Literary',
        'Family Saga|Coming-of-Age|Domestic Fiction|Autofiction|Philosophical Fiction|Experimental Fiction|Literary Realism|Campus Novel|Immigrant Narrative|Epistolary Novel|Magical Realism|Workplace Novel|Novel of Manners|Psychological Realism|Bildungsroman|Character Study|Upmarket Book Club|Southern Literary|Metafiction|Postmodern|Minimalism|Maximalism|Stream of Consciousness|Novel in Stories|Diaspora Fiction|Rural Literary|Urban Literary|Sea Literary|Nature Writing Fiction|Grief Novel|Marriage Novel|Friendship Novel|Artist Novel|Musician Novel|Sports Literary|Political Novel|Novel of Ideas|Fable|Parable|Hysterical Realism|Kitchen Sink Realism|Dirty Realism|Regional Fiction|Lyrical Novel|Fragmentary Novel|Novella|Family Drama|Medical Drama|Legal Drama|Political Drama|Sports Drama|Teen Drama|Social Drama|Small-Town Drama|Workplace Drama|Hospital Drama|School Drama|Melodrama|Soap Opera Saga|Rags to Riches|Riches to Rags|Addiction & Recovery|Prison Drama|Military Drama|Music Industry Drama|Hollywood Drama|Disability Drama|Religious Drama|New Weird|Weird Fiction|Bizarro|Surrealism|Absurdist Fiction|Fabulism|Dreamworld|Interstitial|Liminal Fiction|Impossible Architecture|Living City|Body Transformation|Cosmic Absurdism|Kafkaesque|Borgesian Labyrinth|Oulipo Constraint|Dream Logic'
    ],
    [
        'Comedy',
        'Satire|Parody|Farce|Black Comedy|Comedy of Errors|Absurdist|Workplace Comedy|Comic Fantasy|Comic SF|Picaresque|Cringe Comedy|Slapstick|Mockumentary|Coming-of-Age Comedy|Political Satire|Social Satire|Comedy of Manners|Screwball|Buddy Comedy|Road Comedy|Family Comedy|Wedding Comedy|Heist Comedy|Crime Caper Comedy|Horror Comedy|Spy Spoof|Sitcom-Style|Stoner Comedy|Gross-Out|Deadpan|Surreal Comedy|Fish Out of Water|Body Swap|Time Loop Comedy|Small-Town Comedy|Office Satire|Academic Satire|Corporate Satire|Holiday Comedy|Disaster Comedy|Bureaucratic Absurdism|Superhero Satire'
    ],
    [
        'Western',
        'Classic Western|Revisionist Western|Weird West|Neo-Western|Outlaw Western|Frontier Saga|Lawman Western|Cattle Drive|Gold Rush|Revenge Western|Indigenous Frontier|Acid Western|Range War|Railroad Western|Stagecoach Western|Bounty Hunter Western|Gunslinger|Pioneer Saga|Ranch Saga|Border Western|Mining Town|Cavalry Western|Mountain Man|Homesteader|Horror Western|Romantic Western|Comic Western|Post-Apocalyptic Western|Steampunk Western|Trail Drive|Weird Western'
    ],
    [
        'War & Military',
        'Front Line Combat|Home Front|Resistance & Occupation|Naval Warfare|Submarine Warfare|Aerial Combat|POW & Captivity|Spy War|Anti-War|Guerrilla Warfare|Siege|Aftermath & Veterans|Civil War Story|Special Forces|Tank Warfare|Trench Warfare|Medieval Warfare|Ancient Warfare|Napoleonic Warfare|Colonial War|Desert Warfare|Jungle Warfare|Arctic Warfare|Medic & Nurse Story|War Correspondent|Child Soldiers|Codebreakers|Deserter|Mutiny|Last Stand|Behind Enemy Lines|Occupation Romance|War Crimes Tribunal|Mercenary Company'
    ]
];

export const PREMISE_THEMES: readonly (readonly [PremiseThemeGroup, string])[] = [
    [
        'Family & home',
        'Family Dynamics|Sibling Rivalry|Parenthood|Motherhood|Fatherhood|Generational Trauma|Found Family|Inheritance & Legacy|Marriage|Divorce & Separation|Caretaking|Orphanhood|Homecoming|Adoption|Estrangement|Absent Parents|Blended Families|Family Secrets|Family Business|Ancestry|Raising a Child Alone|Aging Parents|Twinship|Home as Refuge|Leaving Home|Domestic Labor|Family Obligation|Black Sheep|Heirs & Succession'
    ],
    [
        'Growing up & identity',
        'Coming of Age|Identity & Self-Discovery|Gender|Sexuality|Belonging|Cultural Identity|Double Life|Reinvention|Lost Innocence|Imposter Syndrome|Aging|Midlife Crisis|Self-Acceptance|Masks & Personas|Names & Naming|Conformity vs Individuality|Outsider Looking In|First Experiences|Rites of Passage|Becoming a Monster|Bodily Autonomy|Disability|Neurodivergence|Mixed Heritage|Code-Switching|Faith Lost & Found|Second Adolescence|The Self in Pieces|Who Am I Without My Work'
    ],
    [
        'Love & connection',
        'First Love|Forbidden Love|Unrequited Love|Friendship|Loyalty|Betrayal|Jealousy|Obsession|Loneliness & Isolation|Trust|Sacrifice|Second Chances|Desire|Intimacy|Love vs Duty|Love Across Divides|Soulmates|Heartbreak|Infidelity|Devotion|Codependency|Platonic Love|Rivals Who Need Each Other|Unspoken Feelings|Letting Go|Long-Distance Longing|Love After Loss|Chosen Partnership|Toxic Love|Tenderness'
    ],
    [
        'Power & society',
        'Class & Wealth|Power & Corruption|Revolution|Oppression & Resistance|Colonialism|Surveillance|Bureaucracy|Fame & Celebrity|Religion & Faith|Tradition vs Progress|Justice vs Law|War & Its Cost|Propaganda & Truth|Labor & Work|Immigration|Borders|Prejudice|Privilege|Censorship|Capitalism|Exploitation|Political Ambition|Mob Mentality|Cults & Charisma|Rule of Fear|Systemic Injustice|Gentrification|Empire & Decline|Who Writes History|Institutions vs Individuals|Debt|Poverty|Hierarchy|Patriarchy|Rebellion of the Young|Tyranny of the Majority|Whistleblowing|Media & Spectacle|Land & Ownership|Elections & Votes'
    ],
    [
        'Morality',
        'Revenge|Redemption|Guilt & Atonement|Forgiveness|Ambition|Greed|Moral Ambiguity|Good vs Evil|Temptation|Hypocrisy|Free Will vs Fate|Duty vs Desire|The Cost of Power|Ends vs Means|Complicity|Mercy|Honor|Pride & Hubris|Envy|Lust|Sloth & Apathy|Wrath|Gluttony & Excess|Integrity Under Pressure|Necessary Evil|Lesser of Two Evils|The Price of Silence|Corruption of the Innocent|Bargains & Deals|Secrets & Lies|Truth & Deception|Confession|Judgment|Vigilante Justice|Sins of the Father|Making Amends|Loyalty vs Conscience'
    ],
    [
        'Mortality & mind',
        "Grief & Loss|Death & Mortality|Memory|Madness & Sanity|Addiction|Trauma & Healing|Illness|Fear of the Unknown|Survival|Hope & Despair|Mental Health|Immortality|Legacy After Death|Afterlife|Dying Well|Survivor's Guilt|Repression|Dreams vs Reality|Perception vs Reality|Paranoia|Obsession with the Past|Forgetting|Recovery|Resilience|Burnout|Suicide & Its Aftermath|Chronic Pain|Fear of Death|Haunted by the Past|Unreliable Memory|Consciousness|The Body Betrays|Phobias|Panic & Control|Grief That Won't Leave"
    ],
    [
        'Wonder & world',
        'Humanity vs Nature|Technology & Humanity|Exploration & Discovery|Environment & Climate|Science & Hubris|Animals & Kinship|Home & Place|Time|The Sublime|Curiosity|The Unknowable|Wilderness|Cities & Crowds|Progress & Its Price|Artificial Life|What Makes Us Human|Evolution|Extinction|Sea & Sky|Seasons & Cycles|Wonder Lost & Regained|Maps & Territory|Ruins|Frontiers|First Contact with the Other|Machines That Feel|Tampering with Nature|Order vs Chaos|Entropy|Infinity|Fate of the Universe|Small Lives in a Big World'
    ],
    [
        'Everyday life',
        'Slice of Life|Small-Town Life|Community|Rivalry & Competition|Underdog|Escape|Freedom|Art & Creation|Craft & Mastery|Food & Culture|Travel & Journey|Nostalgia|Destiny|Communication & Language|Routine & Ritual|Neighbors|Work-Life Balance|Starting Over|The Daily Grind|Hobbies & Passions|Mentorship|Teaching & Learning|Holidays & Traditions|Hospitality|Dreams Deferred|Making Ends Meet|Moving Away|Retirement|Gardening & Growth|Seasonal Change|Ordinary Heroism|Kindness|Rest|Simple Pleasures|The Commute|Community Theater|Local Legends'
    ],
    [
        'Adventure & conflict',
        "Quest|Chosen One|Reluctant Hero|Fall from Grace|Rise to Power|Coming Home from War|Last Stand|Heist|Escape from Captivity|Rescue|Hunt|Pursuit|Prophecy|Sacrifice for the Many|Brotherhood in Arms|Leadership|Mutiny|Survival Against Odds|Training & Discipline|Tournament|Rivals Become Allies|Mentor's Death|Treasure & Its Curse|Exile|Return of the King|Impostor on the Throne|Uprising|Siege Mentality|The Long Road|Race Against Time|Enemy Within|Stranger in a Strange Land|Lone Wolf|Team Fracture"
    ]
];

export const PREMISE_MOODS: readonly (readonly [string, string])[] = [
    ['Cozy', 'warm|snug|gentle|homey|whimsical|comforting|quaint|unhurried|candlelit|tea-scented|hearthside|soft-edged|charming|nestled|pillowy|neighborly'],
    ['Suspenseful', 'taut|tense|nail-biting|uneasy|coiled|ticking|breathless|watchful|edge-of-seat|knife-edge|wired|razor-thin|simmering|held-breath|pulse-pounding|clockwork'],
    ['Gritty', 'raw|grimy|hard-bitten|brutal|unvarnished|streetwise|sweaty|bruised|smoke-stained|sooty|rough-hewn|knuckle-scarred|diesel-soaked|rust-flecked|bloodshot|scrappy'],
    ['Dark', 'bleak|sinister|oppressive|nihilistic|venomous|morbid|shadowed|foreboding|pitch-black|cruel|corrosive|poisoned|merciless|abyssal|blighted|wicked'],
    ['Eerie', 'uncanny|haunting|ghostly|hushed|liminal|unsettling|otherworldly|spectral|fog-bound|whispering|moonlit|off-kilter|wrong-footed|echoing|still|hollow'],
    ['Whimsical', 'playful|fanciful|quirky|storybook|buoyant|mischievous|sparkling|absurd|candy-colored|topsy-turvy|giggling|curious|bouncing|sugared|dotty|enchanted'],
    ['Melancholic', 'wistful|bittersweet|mournful|elegiac|aching|rain-soaked|nostalgic|lonely|autumnal|faded|sighing|heavy-hearted|blue|twilit|lingering|wounded'],
    ['Romantic', 'yearning|tender|swoony|passionate|intimate|lush|longing|heady|starry-eyed|devoted|breathless|aching|charged|rose-lit|slow-burning|velvet'],
    ['Steamy', 'sultry|heated|languid|provocative|indulgent|feverish|smoldering|silken|sweat-slick|ravenous|wicked|teasing|flushed|unrestrained|decadent|molten'],
    ['Hopeful', 'uplifting|earnest|luminous|healing|triumphant|warm-hearted|resilient|sunlit|dawning|tender|brave|rising|open-handed|green-shoot|gentle|redemptive'],
    ['Adventurous', 'swashbuckling|rollicking|daring|sweeping|kinetic|high-spirited|wanderlust|bold|wind-whipped|sun-bleached|reckless|cliff-hanging|boisterous|salt-sprayed|globe-trotting|rugged'],
    ['Epic', 'grand|mythic|sweeping|operatic|majestic|monumental|legendary|vast|thunderous|world-shaking|ancient|banner-flying|sacred|titanic|fated|imperial'],
    ['Humorous', 'witty|wry|zany|slapstick|deadpan|satirical|irreverent|cheeky|droll|farcical|snarky|goofy|tongue-in-cheek|sly|ridiculous|madcap'],
    ['Paranoid', 'claustrophobic|distrustful|frantic|surveilled|cagey|fevered|spiraling|jittery|watched|gaslit|sleepless|twitchy|fractured|cornered|whispered|static-laced'],
    ['Mysterious', 'enigmatic|cryptic|veiled|intriguing|labyrinthine|misty|secretive|puzzling|ciphered|lantern-lit|shadow-play|riddling|half-seen|layered|murky|arcane'],
    ['Gothic', 'brooding|decadent|crumbling|candlelit|opulent|stormy|ornate|decaying|cathedral-dark|ivy-choked|haunted|feverish|lace-and-bone|tempestuous|ancestral|gloomy'],
    ['Visceral', 'savage|bloody|frenzied|gory|punishing|relentless|feral|explosive|bone-crunching|sinewy|sweat-and-blood|grisly|animal|shattering|unflinching|teeth-bared'],
    ['Contemplative', 'introspective|quiet|meditative|philosophical|spare|lyrical|patient|searching|reflective|hushed|slow|clear-eyed|pensive|observant|still-water|ruminative'],
    ['Tragic', 'doomed|heartbreaking|inevitable|devastating|fatal|haunted|ruinous|sorrowful|fated|crushing|grief-struck|unraveling|star-crossed|hollowed|requiem|lost'],
    ['Surreal', 'hallucinatory|fragmented|kaleidoscopic|hazy|absurdist|slippery|fever-dream|drifting|melting|nonsensical|warped|looping|prismatic|unmoored|uncanny|dream-logic'],
    ['Cynical', 'jaded|sardonic|world-weary|biting|acerbic|disillusioned|bitter|mocking|cold-eyed|sneering|tired|cutting|caustic|unsentimental|cigarette-dry|knowing'],
    ['Chaotic', 'frenetic|unhinged|madcap|breakneck|anarchic|messy|manic|wild|careening|explosive|ricocheting|riotous|scrambled|jagged|neon-blasted|full-throttle'],
    ['Serene', 'tranquil|pastoral|still|soft|airy|idyllic|unhurried|peaceful|dappled|sun-warmed|lapping|meadow-sweet|quiet|balmy|restful|luminous'],
    ['Pulpy', 'lurid|punchy|two-fisted|sensational|brash|campy|garish|rapid-fire|cliffhanger|square-jawed|swaggering|over-the-top|blood-and-thunder|technicolor|wisecracking|breakneck'],
    ['Dread', 'creeping|suffocating|ominous|inescapable|festering|gnawing|wrong|cold|sickly|crawling|airless|tightening|rotting|pressing|bottomless|doom-laden'],
    ['Nostalgic', 'sepia|golden-hour|fond|summery|longing|vintage|rose-tinted|faded|cassette-warm|porch-lit|scrapbook|dog-eared|bittersweet|hometown|campfire|polaroid'],
    ['Tense', 'strained|brittle|pressurized|volatile|bristling|clenched|electric|combustible|stand-off|loaded|fraught|airless|razor|smoldering|fragile|taut'],
    ['Lonely', 'isolated|solitary|empty|echoing|abandoned|windswept|unanchored|silent|forsaken|exiled|wintry|stranded|hollow|untethered|remote|lighthouse-lone'],
    ['Triumphant', 'victorious|soaring|rousing|anthemic|defiant|glorious|heroic|stirring|fist-raised|jubilant|crowning|unbroken|blazing|resounding|exultant|valiant'],
    ['Sensory & lush', 'verdant|perfumed|honeyed|saturated|textured|jewel-toned|overripe|baroque|silk-and-spice|steaming|fragrant|gilded|humid|blooming|tactile|rich'],
    ['Clinical', 'detached|precise|sterile|cold|procedural|exacting|antiseptic|methodical|fluorescent|matter-of-fact|surgical|neutral|observational|analytical|stark|chrome'],
    ['Feverish', 'delirious|sweltering|frenzied|heated|restless|hypnotic|obsessive|throbbing|dizzy|flushed|spinning|hallucinatory|burning|intoxicated|wild-eyed|sleepless']
];

export const PREMISE_POV: readonly (readonly [string, number])[] = [
    ['First person', 34],
    ['Third-person limited', 40],
    ['Multiple third-person limited', 12],
    ['Multiple first-person narrators', 8],
    ['Third-person omniscient', 6]
];

export const PREMISE_TENSE: readonly (readonly [string, number])[] = [
    ['Past', 68],
    ['Present', 32]
];

export const PREMISE_ADULT_GENRES: ReadonlySet<PremiseGenreName> = new Set(['Erotica']);
export const PREMISE_EXTREME_SUBGENRES: ReadonlySet<string> = new Set([
    'Splatterpunk',
    'Extreme Horror'
]);
export const PREMISE_RESTRAINED_EXCLUDED_MOODS: ReadonlySet<string> = new Set(['Steamy']);

/** Sub-genres whose leads are usually children or teenagers. Never dealt as Erotica or with a sexual or romantic mood. */
export const PREMISE_YOUNG_CAST_SUBGENRES: ReadonlySet<string> = new Set([
    'Child Soldiers',
    'Child-in-Peril Horror',
    'Kid Detective',
    'Teen Drama',
    'School Drama',
    'Coming-of-Age',
    'Coming-of-Age Comedy',
    'Bildungsroman',
    'Powered Teens',
    'Sidekick Story',
    'Superhero Academy',
    'Academy Fantasy',
    'Supernatural Academy'
]);
export const PREMISE_YOUNG_CAST_EXCLUDED_MOODS: ReadonlySet<string> = new Set(['Steamy', 'Romantic']);

/** Themes and hook motifs that point at childhood or pupils. Never dealt with a sexual idea. */
export const PREMISE_YOUTH_THEMES: ReadonlySet<string> = new Set([
    'Coming of Age',
    'Lost Innocence',
    'First Experiences',
    'Rites of Passage',
    'Second Adolescence',
    'Corruption of the Innocent',
    'Rebellion of the Young',
    'First Love',
    'Orphanhood',
    'Adoption',
    'Raising a Child Alone'
]);
export const PREMISE_YOUTH_HOOK_MOTIFS: ReadonlySet<string> = new Set(['Dangerous Craft', 'Shattered Wards']);

/** Adult sub-genres that sit outside the adult genres. */
export const PREMISE_ADULT_SUBGENRES: ReadonlySet<string> = new Set(['Erotic Thriller']);

export interface PremiseGenreGuide {
    rel: readonly PremiseGenreName[];
    m: readonly string[];
    x: readonly string[];
    t: readonly PremiseThemeGroup[];
    pov: Readonly<Record<string, number>>;
    tense: Readonly<Record<string, number>>;
}

export const PREMISE_GUIDE: Readonly<Record<PremiseGenreName, PremiseGenreGuide>> = {
    Fantasy: {
        rel: ['Science Fiction', 'Historical', 'Action & Adventure', 'Romance', 'Horror', 'Comedy'],
        m: ['Epic', 'Adventurous', 'Whimsical', 'Mysterious', 'Dark', 'Cozy', 'Triumphant', 'Sensory & lush', 'Melancholic', 'Romantic', 'Gritty'],
        x: ['Clinical', 'Cynical'],
        t: ['Adventure & conflict', 'Power & society', 'Morality', 'Wonder & world'],
        pov: { 'Third-person limited': 1.5, 'Multiple third-person limited': 2.5, 'Third-person omniscient': 1.5 },
        tense: { Past: 1.6 }
    },
    'Science Fiction': {
        rel: ['Fantasy', 'Thriller', 'Action & Adventure', 'War & Military', 'Horror'],
        m: ['Mysterious', 'Tense', 'Clinical', 'Epic', 'Adventurous', 'Dark', 'Paranoid', 'Contemplative', 'Lonely', 'Hopeful'],
        x: ['Steamy', 'Gothic'],
        t: ['Wonder & world', 'Power & society', 'Mortality & mind'],
        pov: { 'Third-person limited': 1.3, 'Multiple third-person limited': 1.6 },
        tense: {}
    },
    Horror: {
        rel: ['Thriller', 'Mystery', 'Fantasy', 'Literary', 'Science Fiction'],
        m: ['Dread', 'Eerie', 'Dark', 'Gothic', 'Visceral', 'Paranoid', 'Suspenseful', 'Lonely', 'Feverish', 'Surreal'],
        x: ['Cozy', 'Whimsical', 'Serene', 'Triumphant', 'Hopeful', 'Romantic', 'Humorous'],
        t: ['Mortality & mind', 'Family & home', 'Morality'],
        pov: { 'First person': 1.6 },
        tense: {}
    },
    Mystery: {
        rel: ['Crime', 'Thriller', 'Historical', 'Comedy'],
        m: ['Mysterious', 'Suspenseful', 'Cozy', 'Gritty', 'Gothic', 'Cynical', 'Tense'],
        x: ['Epic', 'Steamy', 'Chaotic'],
        t: ['Morality', 'Family & home', 'Everyday life', 'Power & society'],
        pov: { 'First person': 1.5, 'Third-person limited': 1.4 },
        tense: { Past: 1.6 }
    },
    Thriller: {
        rel: ['Crime', 'Mystery', 'Horror', 'Action & Adventure', 'Science Fiction'],
        m: ['Suspenseful', 'Tense', 'Paranoid', 'Dark', 'Gritty', 'Dread', 'Clinical', 'Feverish'],
        x: ['Cozy', 'Whimsical', 'Serene', 'Humorous'],
        t: ['Morality', 'Power & society', 'Mortality & mind', 'Love & connection'],
        pov: { 'First person': 1.3, 'Multiple first-person narrators': 2, 'Multiple third-person limited': 1.6 },
        tense: { Present: 2 }
    },
    Crime: {
        rel: ['Mystery', 'Thriller', 'Comedy', 'Western', 'Historical'],
        m: ['Gritty', 'Cynical', 'Dark', 'Tense', 'Pulpy', 'Suspenseful', 'Melancholic'],
        x: ['Cozy', 'Whimsical', 'Serene', 'Epic'],
        t: ['Morality', 'Power & society', 'Family & home'],
        pov: { 'First person': 1.6, 'Third-person limited': 1.3 },
        tense: { Past: 1.5 }
    },
    Romance: {
        rel: ['Comedy', 'Erotica', 'Historical', 'Fantasy', 'Literary'],
        m: ['Romantic', 'Steamy', 'Cozy', 'Hopeful', 'Humorous', 'Nostalgic', 'Sensory & lush', 'Tense', 'Melancholic'],
        x: ['Dread', 'Visceral', 'Clinical', 'Cynical', 'Eerie'],
        t: ['Love & connection', 'Family & home', 'Growing up & identity', 'Everyday life'],
        pov: { 'First person': 2, 'Multiple first-person narrators': 3 },
        tense: { Present: 1.8 }
    },
    Erotica: {
        rel: ['Romance', 'Fantasy', 'Horror', 'Science Fiction'],
        m: ['Steamy', 'Romantic', 'Sensory & lush', 'Feverish', 'Dark', 'Tense'],
        x: ['Clinical', 'Lonely', 'Tragic', 'Dread'],
        t: ['Love & connection', 'Growing up & identity', 'Morality'],
        pov: { 'First person': 2.2, 'Multiple first-person narrators': 2 },
        tense: { Present: 2 }
    },
    'Action & Adventure': {
        rel: ['Fantasy', 'Science Fiction', 'Thriller', 'War & Military', 'Western', 'Historical'],
        m: ['Adventurous', 'Pulpy', 'Triumphant', 'Epic', 'Chaotic', 'Humorous', 'Tense', 'Visceral'],
        x: ['Contemplative', 'Serene', 'Melancholic', 'Clinical'],
        t: ['Adventure & conflict', 'Wonder & world', 'Love & connection'],
        pov: { 'Third-person limited': 1.5, 'Multiple third-person limited': 1.5 },
        tense: { Past: 1.3 }
    },
    Historical: {
        rel: ['Literary', 'Romance', 'War & Military', 'Mystery', 'Action & Adventure'],
        m: ['Nostalgic', 'Melancholic', 'Epic', 'Romantic', 'Gritty', 'Contemplative', 'Tragic', 'Sensory & lush', 'Gothic'],
        x: ['Chaotic', 'Pulpy', 'Surreal'],
        t: ['Power & society', 'Family & home', 'Love & connection', 'Morality'],
        pov: { 'Third-person limited': 1.5, 'Third-person omniscient': 2 },
        tense: { Past: 2 }
    },
    Literary: {
        rel: ['Historical', 'Comedy', 'Romance', 'Fantasy', 'Science Fiction'],
        m: ['Contemplative', 'Melancholic', 'Nostalgic', 'Lonely', 'Tragic', 'Surreal', 'Serene', 'Cynical', 'Hopeful'],
        x: ['Pulpy', 'Steamy'],
        t: ['Growing up & identity', 'Family & home', 'Mortality & mind', 'Everyday life', 'Love & connection'],
        pov: { 'First person': 1.4, 'Third-person limited': 1.2 },
        tense: {}
    },
    Comedy: {
        rel: ['Romance', 'Fantasy', 'Science Fiction', 'Crime', 'Literary'],
        m: ['Humorous', 'Whimsical', 'Chaotic', 'Cynical', 'Cozy', 'Pulpy', 'Surreal'],
        x: ['Dread', 'Tragic', 'Visceral', 'Clinical', 'Lonely'],
        t: ['Everyday life', 'Family & home', 'Love & connection', 'Power & society'],
        pov: { 'First person': 1.8 },
        tense: {}
    },
    Western: {
        rel: ['Historical', 'Action & Adventure', 'Crime', 'Horror', 'War & Military'],
        m: ['Gritty', 'Lonely', 'Epic', 'Adventurous', 'Melancholic', 'Cynical', 'Visceral', 'Triumphant'],
        x: ['Cozy', 'Whimsical', 'Clinical', 'Surreal'],
        t: ['Morality', 'Adventure & conflict', 'Wonder & world', 'Power & society'],
        pov: { 'Third-person limited': 1.4, 'First person': 1.3 },
        tense: { Past: 2 }
    },
    'War & Military': {
        rel: ['Historical', 'Action & Adventure', 'Science Fiction', 'Thriller', 'Literary'],
        m: ['Gritty', 'Tragic', 'Visceral', 'Tense', 'Epic', 'Melancholic', 'Lonely', 'Dread', 'Triumphant'],
        x: ['Cozy', 'Whimsical', 'Humorous', 'Serene', 'Steamy'],
        t: ['Adventure & conflict', 'Mortality & mind', 'Morality', 'Power & society'],
        pov: { 'Multiple third-person limited': 2, 'First person': 1.3 },
        tense: { Past: 1.5 }
    }
};
