/**
 * Deterministic fake LLM for the golden suite's mocked-pipeline scenario.
 *
 * Evaluated inside the browser page; defines window.__goldenMockLlm(prompt, systemPrompt, isJson, logName).
 * Every answer is a pure function of its inputs, so the same build always produces the same run and two
 * builds that send the same prompts produce the same story.
 *
 * Strategy:
 *  - reviewers and auditors always pass;
 *  - agents whose prompt carries an <output_format_description> get that template echoed back,
 *    which is structurally valid for every structure-tier parser;
 *  - the scene planner, prose writer, polish pass, and JSON agents get small purpose-built generators.
 */
(function installGoldenMockLlm() {
    const lastFormatTemplate = (text) => {
        const matches = [...String(text || '').matchAll(/<output_format_description>([\s\S]*?)<\/output_format_description>/g)];
        return matches.length ? matches[matches.length - 1][1].trim() : '';
    };

    const seededRandom = (text) => {
        let h = 2166136261;
        for (let i = 0; i < text.length; i += 7) {
            h ^= text.charCodeAt(i);
            h = Math.imul(h, 16777619) >>> 0;
        }
        return () => {
            h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
            return h / 4294967296;
        };
    };

    const SCENE_SETTINGS = [
        'Oakhaven Harbor Quay',
        'Customs Ledger Office',
        'Outer Breakwater Pier',
        'Drydock Slipway Shed',
        'Harbor Watchtower Loft',
        'Maritime Chart Cellar',
        'Saltmarsh Causeway Tollhouse',
        'Granite Lighthouse Spiral'
    ];

    const SCENE_EXIT_HOOKS = [
        'Lanterns flicker across the granite breakwater as storm bells toll.',
        'Footsteps retreat behind stacked timber crates near the customs gate.',
        'Salt spray rattles the brass barometer inside the watchtower loft.',
        'Cold fog swallows the ferry slip before the harbor master arrives.',
        'Iron chains groan beneath the drydock hull while bells strike midnight.',
        'Wet parchment tears loose inside the dusty clerk alcove upstairs.',
        'Oars slap dark channel water beside the rusted mooring buoy.',
        'Wax seals crack open beneath warm candlelight in the map cellar.',
        'Gull cries echo past the sunken seawall as dawn breaks pale.',
        'Shuttered windows bang sharply along the cobble lane above the wharf.'
    ];

    const SEQUENCE_BEATS = [
        {
            start: 'Quiet morning ledger inspection begins along the sunlit timber wharf with ordinary cargo tallies.',
            climax: 'A missing shipping folio exposes tampered weights tucked behind the brass scale cabinet.',
            end: 'Heavy fog drifts over the outer jetty as a strange courier signals from the breakwater.'
        },
        {
            start: 'Damp harbour air gathers around the customs archway while clerks sort unopened mail sacks.',
            climax: 'Confronting the reluctant signalman forces a hidden lighthouse cipher onto the counter.',
            end: 'Urgent hooves clatter down cobblestone alleys toward the shuttered telegraph room.'
        },
        {
            start: 'Oil lamps burn steady inside the chart loft while compass needles tremble on oak desks.',
            climax: 'Comparing coastal soundings reveals an uncharted reef marked in crimson surveyors ink.',
            end: 'Saltwater seeps beneath the cellar hatch as midnight watch horns sound across the bay.'
        },
        {
            start: 'Rain lashes tiled rooftops above the drydock slipway while riggers coil hemp cables.',
            climax: 'Intercepting the smugglers barge traps both rivals inside the flooded sluice chamber.',
            end: 'Broken iron bolts scatter across slick flagstones as distant patrol whistles pierce the squall.'
        },
        {
            start: 'Grey daylight filters through salt-crusted portholes aboard the moored survey brigantine.',
            climax: 'Unlocking the captain strongbox unearths forged insurance deeds signed by civic aldermen.',
            end: 'Anchor chains rattle loose against granite pilings while armed cutters block the estuary.'
        },
        {
            start: 'Chill autumn wind sweeps past the headland chapel where pensioners mend torn fishing nets.',
            climax: 'Pressing the retired keeper breaks decades of silence about the vanished lantern tender.',
            end: 'Smoke curls from the abandoned signal beacon high above the jagged basalt cliffs.'
        },
        {
            start: 'Pale twilight settles over the saltmarsh causeway as wagons roll toward the tollhouse.',
            climax: 'Ambush lanterns flare across reed beds and scatter the escort into waist-deep mire.',
            end: 'A single waterproof tin survives the mudslide bearing coordinates for the outer shoal.'
        },
        {
            start: 'Storm surf hammers the granite lighthouse spiral while copper shutters strain against gales.',
            climax: 'Igniting the fresnel prism unmasks the conspiracy before the assembled fleet commissioners.',
            end: 'Clear dawn breaks over calm blue straits as true harbour beacons resume their steady sweep.'
        },
        {
            start: 'Crisp winter frost coats the observatory dome while apprentices calibrate bronze sextants.',
            climax: 'Tracing star altitudes proves the official almanac omitted three crucial tidal tables.',
            end: 'Sealed dispatches leave the citadel tower bound for distant maritime tribunals.'
        },
        {
            start: 'Warm hearth smoke rises beside the cooperage yard where barrels dry near cedar stacks.',
            climax: 'Auditing timber receipts catches the syndicate quartermaster altering quay manifests.',
            end: 'Bells chime dusk across the upper plaza while magistrates summon witnesses to testify.'
        },
        {
            start: 'Bright noon glare shimmers off limestone warehouses lining the eastern canal basin.',
            climax: 'Publicly reading the recovered logbook collapses the merchant cartel alibi in court.',
            end: 'Crowds disperse along the promenade while coastal bells ring out an honest tally.'
        },
        {
            start: 'Gentle evening breeze stirs canvas awnings above the restored maritime archive portico.',
            climax: 'Archiving the final testimony secures restitution for every displaced keeper family.',
            end: 'Steady twilight settles along peaceful headlands as fresh ink dries in clean ledgers.'
        }
    ];

    const planScenes = (prompt, systemPrompt) => {
        const tpl = lastFormatTemplate(prompt) || lastFormatTemplate(systemPrompt);
        const template = (tpl.match(/<scene>[\s\S]*?<\/scene>/) || [''])[0];
        const count = Number((prompt.match(/Plan approximately (\d+)/) || [])[1] || 3);
        const seq = Number((prompt.match(/for Sequence (\d+)/) || [])[1] || 1);
        const cast = [...prompt.matchAll(/^- ([^(\n]+?) \(/gm)].map((m) => m[1].trim());
        const pov = cast[0] || 'Protagonist';
        const scenes = [];
        for (let i = 1; i <= count; i++) {
            const exitHook = SCENE_EXIT_HOOKS[(seq * 3 + i - 1) % SCENE_EXIT_HOOKS.length];
            const settingName = SCENE_SETTINGS[(seq * 2 + i - 1) % SCENE_SETTINGS.length];
            const transitionCue = i === 1 ? 'Opening of the sequence' : 'An hour later across the harbor';
            scenes.push(template
                .replace(/<scene_id>[\s\S]*?<\/scene_id>/, `<scene_id>${seq}.${i}</scene_id>`)
                .replace(/<title>[\s\S]*?<\/title>/, `<title>Mock Scene ${seq}.${i}</title>`)
                .replace(/<scene_type>[\s\S]*?<\/scene_type>/, `<scene_type>${i % 2 ? 'PROACTIVE' : 'REACTIVE'}</scene_type>`)
                .replace(/<scene_style>[\s\S]*?<\/scene_style>/, `<scene_style>${i % 2 ? 'RELATIONAL' : 'REFLECTION'}</scene_style>`)
                .replace(/<dominant_narrative_mode>[\s\S]*?<\/dominant_narrative_mode>/, `<dominant_narrative_mode>${i % 2 ? 'RELATIONAL' : 'REFLECTION'}</dominant_narrative_mode>`)
                .replace(/<pov_character>[\s\S]*?<\/pov_character>/, `<pov_character>${pov}</pov_character>`)
                .replace(/<characters_present>[\s\S]*?<\/characters_present>/, `<characters_present>${cast.slice(0, 2).join(', ') || pov}</characters_present>`)
                .replace(/<setting>[\s\S]*?<\/setting>/, `<setting>${settingName}, Sequence ${seq}</setting>`)
                .replace(/<transition_from_prev>[\s\S]*?<\/transition_from_prev>/, `<transition_from_prev>${transitionCue}</transition_from_prev>`)
                .replace(/<staging_and_atmosphere>[\s\S]*?<\/staging_and_atmosphere>/, `<staging_and_atmosphere>Salt wind sweeps across ${settingName} where harbor lanterns swing above stacked crates and ledger benches.</staging_and_atmosphere>`)
                .replace(/<goal>[\s\S]*?<\/goal>/, `<goal>Verify the manifest discrepancy before the tide shifts.</goal>`)
                .replace(/<scene_events>[\s\S]*?<\/scene_events>/, `<scene_events>${pov} arrives at the harbor bench, tests the locked manifest drawer against rising suspicion, and uncovers a smudged tally mark that forces an immediate change of plan before exiting.</scene_events>`)
                .replace(/<turning_point>[\s\S]*?<\/turning_point>/, `<turning_point>${pov} spots the freshly scraped seal wax on the ledger edge.</turning_point>`)
                .replace(/<stakes_shift>[\s\S]*?<\/stakes_shift>/, `<stakes_shift>Guarded routine -> Open suspicion</stakes_shift>`)
                .replace(/<scene_dynamics>[\s\S]*?<\/scene_dynamics>/, `<scene_dynamics>Subtextual Evasion, Environmental Friction</scene_dynamics>`)
                .replace(/<secret_tension>[\s\S]*?<\/secret_tension>/, '<secret_tension>LOW</secret_tension>')
                .replace(/<knowledge_shifts>[\s\S]*?<\/knowledge_shifts>/, '<knowledge_shifts></knowledge_shifts>')
                .replace(/<exit_hook>[\s\S]*?<\/exit_hook>/, `<exit_hook>${exitHook}</exit_hook>`));
        }
        return `<response>\n  <scenes>\n${scenes.join('\n')}\n  </scenes>\n</response>`;
    };

    const planSequences = (prompt, systemPrompt) => {
        const tpl = lastFormatTemplate(prompt) || lastFormatTemplate(systemPrompt);
        const seqMatch = tpl.match(/<sequence>[\s\S]*?<\/sequence>/);
        if (!seqMatch) return tpl;
        const seqTpl = seqMatch[0];
        const actLines = [...tpl.matchAll(/^- Act (\d+): (.+)$/gm)];
        const items = [];
        for (const [, actNum, rest] of actLines) {
            for (const m of rest.matchAll(/Sequence (\d+) \(([^)]+)\)/g)) {
                items.push({ num: m[1], act: actNum, fn: m[2] });
            }
        }
        if (items.length === 0) return tpl;
        const blocks = items.map(({ num, act, fn }) => {
            const beat = SEQUENCE_BEATS[(Number(num) - 1) % SEQUENCE_BEATS.length];
            return seqTpl
                .replace(/<number>[\s\S]*?<\/number>/, `<number>${num}</number>`)
                .replace(/<parent_act>[\s\S]*?<\/parent_act>/, `<parent_act>${act}</parent_act>`)
                .replace(/<title>[\s\S]*?<\/title>/, `<title>Sequence ${num} Title</title>`)
                .replace(/<sequence_function>[\s\S]*?<\/sequence_function>/, `<sequence_function>${fn}</sequence_function>`)
                .replace(/<starting_state>[\s\S]*?<\/starting_state>/, `<starting_state>${beat.start}</starting_state>`)
                .replace(/<sequence_climax>[\s\S]*?<\/sequence_climax>/, `<sequence_climax>${beat.climax}</sequence_climax>`)
                .replace(/<ending_hook>[\s\S]*?<\/ending_hook>/, `<ending_hook>${beat.end}</ending_hook>`);
        });
        return `<response>\n  <sequences>\n${blocks.join('\n')}\n  </sequences>\n</response>`;
    };

    const writeProse = (prompt) => {
        const target = Number(((prompt.match(/approximately ([\d,]+) words/) || [])[1] || '600').replace(/,/g, ''));
        const rnd = seededRandom(prompt);
        const pick = (list) => list[Math.floor(rnd() * list.length)];
        const who = ((prompt.match(/character present: ([^)\n]+)\)/) || prompt.match(/<pov_character>([^<]+)</) || [])[1] || 'Maren')
            .trim().split(',')[0];
        const subjects = [who, 'She', 'The keeper', who, 'The harbor', 'A gull', 'The lamp', 'Her ledger', 'The tide'];
        const verbs = ['crossed', 'studied', 'lifted', 'counted', 'turned toward', 'set down', 'remembered', 'walked past', 'opened', 'folded', 'carried', 'watched'];
        const objects = ['the wet planks of the pier', 'a column of smudged figures', 'the brass weights on the shelf', 'the lantern by the door', 'the long grey water', 'a ring of dried salt', 'the ledger with the cracked spine', 'the rope coiled at the bollard', 'the shuttered customs house', 'a page gone soft with damp'];
        const tails = ['while the wind worked at the shutters', 'and the smell of tar came up from below', 'as the bell on the mole rang twice', 'before the light went out of the west', 'and nobody on the quay looked up', 'though the ink had not yet dried', 'until the kettle began to tick on the stove', 'with the tide already turning under the piles'];
        const spoken = [`"Not this page," ${who} said quietly.`, `"Count it again," ${who} muttered.`, `"Three weeks gone," ${who} whispered to the empty room.`, `"Somebody scraped it clean," ${who} said.`];
        const paragraphs = [];
        let words = 0;
        while (words < target) {
            const sentences = [];
            const n = 4 + Math.floor(rnd() * 3);
            for (let i = 0; i < n; i++) {
                const sentence = rnd() < 0.14
                    ? pick(spoken)
                    : `${pick(subjects)} ${pick(verbs)} ${pick(objects)} ${pick(tails)}, number ${words + i} in the tally.`;
                sentences.push(sentence);
                words += sentence.split(/\s+/).length;
            }
            paragraphs.push(sentences.join(' '));
        }
        return `<prose_text>\n${paragraphs.join('\n\n')}\n</prose_text>`;
    };

    window.__goldenMockLlm = async (prompt, systemPrompt, isJson, logName) => {
        const p = String(prompt || '');
        const sys = String(systemPrompt || '');
        const name = String(logName || '');

        if (/review/i.test(name)) {
            return '<response><status>PASS</status><critique_analysis>Deterministic mock review: accepted.</critique_analysis></response>';
        }
        if (/^Style & Sensory Polish/.test(name)) {
            const draft = (p.match(/<draft_prose>([\s\S]*?)<\/draft_prose>/) || [])[1] || '';
            return `<polished_prose>${draft.trim()}</polished_prose>`;
        }
        if (/^Continuity Auditor/.test(name)) return '<audit_status>PASS</audit_status>';
        if (/^Scene Boundary Continuity Auditor/.test(name)) return '<continuity_status>PASS</continuity_status>';
        if (/^Surgical Editor/.test(name)) return '<edits></edits>';
        if (/^Archivist/.test(name)) return '{}';
        if (/^Scene (?:Planner|Agent)/.test(name)) return planScenes(p, sys);
        if (/^Sequence Agent/.test(name)) return planSequences(p, sys);
        if (/^Writing Agent/.test(name) || /<prose_text>/.test(lastFormatTemplate(p))) return writeProse(p);
        if (isJson) return '{}';
        return lastFormatTemplate(p) || lastFormatTemplate(sys);
    };
})();
