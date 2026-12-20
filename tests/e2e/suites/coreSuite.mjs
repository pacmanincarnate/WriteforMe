import fs from 'node:fs';
import path from 'node:path';
import { sleep, waitForAppMount } from '../lib/cdpSession.mjs';
import { buildSeedFixtureScript, EXPECTED_LEGACY_PROMPT_KEYS, EXPECTED_MODERN_PROMPT_KEYS } from '../lib/seedFixture.mjs';
import { runPersistenceEditorSuite } from './persistenceEditorSuite.mjs';

export async function runCoreSuite({ cdp, exceptions, badStaticResponses, baseUrl, screenshotDir, results, isLegacy = false }) {
    const assert = (name, cond, detail = '') => {
        if (cond) {
            results.passed.push(name);
            console.log(`  [PASS] ${name}`);
        } else {
            results.failed.push({ name, detail });
            console.error(`  [FAIL] ${name}${detail ? ' -> ' + detail : ''}`);
        }
    };

    // 1. Mount & Prompt Keys
    const mountState = await waitForAppMount(cdp, baseUrl);
    assert('App mounts into #root (>2000 bytes)', mountState.rootLen > 2000, `len=${mountState.rootLen}`);

    const expectedKeys = isLegacy ? EXPECTED_LEGACY_PROMPT_KEYS : EXPECTED_MODERN_PROMPT_KEYS;
    const promptCheck = await cdp.eval(`(() => {
        const expected = ${JSON.stringify(expectedKeys)};
        const keys = Object.keys(window.PROMPTS || {});
        const missing = expected.filter(k => !keys.includes(k));
        return { count: keys.length, missing };
    })()`, false);
    assert('window.PROMPTS has all 59+ expected keys', promptCheck.count >= 59 && promptCheck.missing.length === 0, JSON.stringify(promptCheck));

    // 2. Seed rich story + settings and reload to verify persistence hydration
    await cdp.eval(buildSeedFixtureScript(), true);
    await waitForAppMount(cdp, baseUrl);
    await sleep(600);

    const hydrated = await cdp.eval(`(() => ({
        activeId: localStorage.getItem('ellipsisprose_active_story_id'),
        geminiKey: localStorage.getItem('gemini_api_key'),
        bodyText: document.body.innerText.slice(0, 2000),
        hasSaltClockTitle: document.body.innerText.includes('The Salt Clock')
    }))()`, false);
    assert('Seeded story & settings hydrate across full reload', hydrated.activeId === 'golden_story_1' && hydrated.geminiKey === 'AIzaGoldenTestKey12345' && hydrated.hasSaltClockTitle, JSON.stringify({ activeId: hydrated.activeId, hasSaltClockTitle: hydrated.hasSaltClockTitle }));

    // 3. Bridge API
    const bridgeRes = await cdp.eval(`(async () => {
        const b = window.EllipsisProseBridge;
        const status = await b.getStatus();
        const cfg = await b.getModelConfig();
        const stories = await b.listStories();
        const pipe = await b.getPipelineStatus();
        const logs = await b.getLogs(5);
        return {
            version: b.version,
            statusTitle: status?.storyTitle,
            hasGemini: cfg?.hasGeminiKey,
            storiesLen: Array.isArray(stories?.stories) ? stories.stories.length : (Array.isArray(stories) ? stories.length : -1),
            hasPipe: typeof pipe?.loading === 'boolean',
            logsOk: Array.isArray(logs?.logs || logs)
        };
    })()`, true);
    assert('EllipsisProseBridge actions work', bridgeRes.statusTitle === 'The Salt Clock' && bridgeRes.hasGemini && bridgeRes.hasPipe && bridgeRes.logsOk, JSON.stringify(bridgeRes));

    // Helper to click a button by exact title or visible label text
    const clickButton = async (selectorOrText, by = 'title') => {
        return cdp.eval(`(() => {
            const target = ${JSON.stringify(selectorOrText)};
            const mode = ${JSON.stringify(by)};
            const btns = Array.from(document.querySelectorAll('button'));
            let btn = null;
            if (mode === 'title') {
                btn = btns.find(b => b.getAttribute('title') === target);
            } else if (mode === 'aria-label') {
                btn = btns.find(b => b.getAttribute('aria-label') === target);
            } else if (mode === 'text') {
                btn = btns.find(b => (b.innerText || '').trim().includes(target));
            }
            if (!btn) return { clicked: false };
            btn.click();
            return { clicked: true, text: (btn.innerText || '').trim().slice(0, 60) };
        })()`, false);
    };

    const capture = async (name) => {
        if (!screenshotDir) return;
        fs.mkdirSync(screenshotDir, { recursive: true });
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(screenshotDir, `${name}.png`), Buffer.from(shot.data, 'base64'));
    };

    // 4. Traverse all 16 views + Light/Dark screenshots
    await clickButton('Bookshelf', 'title');
    await sleep(300);
    let mainLen = await cdp.eval(`document.querySelector('main')?.innerText.length || 0`, false);
    assert('View [library] renders cleanly', mainLen > 50, `len=${mainLen}`);
    await capture('library_light');

    // Toggle Dark Mode & capture library_dark
    const lightBg = await cdp.eval(`getComputedStyle(document.documentElement).getPropertyValue('--bg-void').trim()`, false);
    await clickButton('Toggle Theme', 'aria-label');
    await sleep(250);
    const darkInfo = await cdp.eval(`({
        hasDarkClass: document.documentElement.classList.contains('dark'),
        bgVoid: getComputedStyle(document.documentElement).getPropertyValue('--bg-void').trim()
    })`, false);
    assert('Light & Dark CSS tokens switch cleanly', lightBg !== darkInfo.bgVoid && darkInfo.hasDarkClass, JSON.stringify({ lightBg, darkInfo }));
    await capture('library_dark');

    await clickButton('Settings', 'title');
    await sleep(300);
    mainLen = await cdp.eval(`document.querySelector('main')?.innerText.length || 0`, false);
    assert('View [settings] renders cleanly', mainLen > 100, `len=${mainLen}`);
    await capture('settings_dark');

    await clickButton('Toggle Theme', 'aria-label');
    await sleep(250);

    await clickButton('New Story', 'title');
    await sleep(300);
    mainLen = await cdp.eval(`document.querySelector('main')?.innerText.length || 0`, false);
    assert('View [setup] renders cleanly', mainLen > 100, `len=${mainLen}`);
    await capture('setup_light');

    await clickButton('Overview & World Bible', 'title');
    await sleep(300);
    mainLen = await cdp.eval(`document.querySelector('main')?.innerText.length || 0`, false);
    assert('View [dashboard] renders cleanly', mainLen > 100, `len=${mainLen}`);

    for (const [viewKey, label] of [
        ['cast', 'Cast & Characters'],
        ['relationships', 'Character Dynamics'],
        ['lore', 'World & Archives'],
        ['inspector', 'Memory Search']
    ]) {
        const res = await clickButton(label, 'text');
        await sleep(250);
        const len = await cdp.eval(`document.querySelector('main')?.innerText.length || 0`, false);
        assert(`View [${viewKey}] renders cleanly`, res.clicked && len > 50, JSON.stringify({ res, len }));
    }

    await clickButton('Live Progress', 'title');
    await sleep(250);
    assert('View [pipeline] renders cleanly', (await cdp.eval(`document.querySelector('main')?.innerText.length || 0`, false)) > 50);

    await clickButton("Author's Log (LLM Logs)", 'title');
    await sleep(250);
    assert('View [logs] renders cleanly', (await cdp.eval(`document.querySelector('main')?.innerText.length || 0`, false)) > 50);

    await clickButton('Novel Structure', 'title');
    await sleep(300);
    assert('View [structure] renders cleanly', (await cdp.eval(`document.querySelector('main')?.innerText.length || 0`, false)) > 50);

    const seqClick = await clickButton('Seq 1:', 'text');
    await sleep(250);
    assert('View [sequence_dashboard] renders cleanly', seqClick.clicked && (await cdp.eval(`document.querySelector('main')?.innerText.length || 0`, false)) > 50);

    const scnClick = await clickButton('1.1. The Salt-Stained Page', 'text');
    await sleep(300);
    await clickButton('Manuscript', 'text');
    await sleep(250);
    const writerInfo = await cdp.eval(`(() => {
        const m = document.querySelector('main');
        const text = m?.innerText || '';
        const taVals = Array.from(m?.querySelectorAll('textarea') || []).map(t => t.value).join('\\n');
        return { textLen: text.length, hasProse: text.includes('iron-gall ink') || taVals.includes('iron-gall ink') };
    })()`, false);
    assert('View [writer] renders seeded scene prose', scnClick.clicked && writerInfo.hasProse, JSON.stringify(writerInfo));
    await capture('writer_light');

    for (const [viewKey, label] of [
        ['directive', 'Request Change'],
        ['editorial', 'Developmental Polish']
    ]) {
        const res = await clickButton(label, 'text');
        await sleep(250);
        const len = await cdp.eval(`document.querySelector('main')?.innerText.length || 0`, false);
        assert(`View [${viewKey}] renders cleanly`, res.clicked && len > 50, JSON.stringify({ res, len }));
    }

    await clickButton('Reading & Listening Room', 'title');
    await sleep(400);
    const readerText = await cdp.eval(`document.querySelector('main')?.innerText || ''`, false);
    assert('View [reader] renders story prose cleanly', readerText.includes('The Salt Clock') || readerText.includes('iron-gall ink'), `len=${readerText.length}`);
    await capture('reader_light');

    await cdp.eval(`(() => {
        const b = Array.from(document.querySelectorAll('button')).find(x => (x.getAttribute('title') || '').includes('Exit') || (x.innerText || '').includes('Exit'));
        if (b) b.click();
    })()`, false);
    await sleep(300);
    await clickButton('Bookshelf', 'title');
    await sleep(250);

    await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 844,
        deviceScaleFactor: 2,
        mobile: true
    });
    await sleep(300);
    const mobileOverflow = await cdp.eval(`({
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth
    })`, false);
    assert('Mobile 390x844 has zero horizontal overflow', mobileOverflow.scrollW <= mobileOverflow.innerW + 2, JSON.stringify(mobileOverflow));
    await capture('mobile_390_light');

    await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: 1440,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false
    });
    await sleep(200);

    // 5. Pure Domain Golden Contracts (executed inside real browser runtime)
    const domainReport = await cdp.eval(`(async () => {
        const out = {};

        // AI Slop & Naming Audit
        const slopCfg = window.normalizeSlopConfig(null, ['ozone_custom']);
        const slopRes = window.scanTextForSlop(
            'A tapestry of silence fell across the room. Not merely cold, but glacial. His knuckles whitened as a shiver ran down his spine. ozone_custom lingered.',
            { slopConfig: slopCfg, customBannedPhrases: ['ozone_custom'] }
        );
        out.slopActionable = Boolean(slopRes?.summary?.hasActionableItems);
        out.slopTotalHits = (slopRes?.hardHits?.length || 0) + (slopRes?.flagHits?.length || 0) + (slopRes?.patternHits?.length || 0) + (slopRes?.closerHits?.length || 0);

        const nameAudit = window.auditEntityNamesAndPlaces({
            characters: [{ name: 'Elara Vance' }],
            places: [{ name: 'Aethelgard' }]
        });
        out.nameAuditViolations = (nameAudit?.violations?.length || 0) + (nameAudit?.hardViolations?.length || 0);
        out.cascadingRename = window.applyCascadingNameReplacements('Elara Vance met Elara.', { 'Elara Vance': 'Mira Solis', 'Elara': 'Mira' });
        out.bannedCount = window.countBannedPhrases('ozone and more ozone', ['ozone']).count;

        // XML, JSON, Markdown
        const escaped = window.escapeXml('<tag attr="1">&');
        out.xmlRoundTrip = window.decodeXmlEntities(escaped) === '<tag attr="1">&';
        out.extractTag = window.extractTag('<box><title>Clock</title></box>', 'title');
        out.extractAllTags = window.extractAllTags('<i >a</i><i>b</i>', 'i').length;
        const circ = { a: 1 }; circ.self = circ;
        const circStr = window.safeJsonStringify(circ);
        out.circularSafe = circStr.includes('[Circular]');
        out.readerProse = window.formatReaderProse('Paragraph one.\\n\\nParagraph two.');

        // Lore Chunking, Partitioning & BM25
        const bigSection = ('# Chapter Lore\\n\\n' + 'The harbor bells tolled across the salt flats every winter equinox. '.repeat(35)).repeat(3);
        const chunks = window.splitTextIntoBoundaryAwareChunks(bigSection, 1200, 1800, 200);
        out.chunkCount = chunks.length;
        out.noBrokenWords = chunks.every((c, idx) => typeof c?.text === 'string' && c.text.trim().length > 0 && (idx === 0 || !/^[a-z]/.test(c.text.trim())));
        const sections = window.partitionLoreIntoSemanticSections(bigSection, 1800, 2500, 300);
        out.sectionCount = sections.length;
        const bm25 = window.searchLoreLexical('brass salt clock chronometer', [
            { topic: 'Bakery', detail: 'Fresh rye bread every morning.' },
            { topic: 'Brass Salt-Clock', detail: 'A tidal chronometer calibrated with brine weights.' }
        ]);
        out.bm25Top = bm25?.[0]?.metadata?.topic || '';

        // GESM & Active State
        const testStory = {
            title: 'Test',
            cast: [{ id: 'c1', name: 'Maren' }],
            acts: [{ number: 1, title: 'Act 1', description: 'Maren investigates the harbor.' }],
            sequences: [{ number: 1, parent_act: 1, title: 'Seq 1' }],
            scenes: { '0': [{ number: '1.1', title: 'S1', characters_present: ['Maren'], scene_type: 'PROACTIVE', value_shift: { start_state: 'A', end_state: 'B' } }] },
            lore: [{ topic: 'Salt-Clock', detail: 'Measures brine', description: 'World Bible Setting', valid_from_act: 1, valid_from_scene: 1 }]
        };
        const g = window.ensureEpistemicGraph(testStory);
        await window.commitEpistemicSceneDeltas(testStory, [], '1.1');
        const activeState = window.compileActiveState(testStory, testStory.scenes['0'][0], testStory.cast);
        out.gesmOk = Boolean(g && activeState);

        // Validators, Surgical Edits, Length Control, Rollback
        const valRes = window.validateStructuralOutput('Act Agent', {
            acts: [
                { number: 1, description: 'Act one establishes the harbor mystery and forces Maren to confront the altered winter logs.' },
                { number: 2, description: 'Act two escalates the conspiracy when the decommissioned lighthouse reveals hidden manifests.' },
                { number: 3, description: 'Act three brings the equinox gale confrontation and restores the true maritime archive.' }
            ]
        });
        out.actValid = Boolean(valRes?.valid);
        out.reviewPass = window.extractReviewStatus('<review><status>PASS</status><critique_analysis>Strong</critique_analysis></review>')?.status;
        const editRes = window.applySurgicalEditsDetailed(
            'He walked down the quiet road.',
            '<edit><search>quiet road</search><replace>cobblestone lane</replace></edit>'
        );
        out.surgicalEdited = editRes?.text || '';
        const seqPlan = window.computeSequenceLengthPlan({ book_type: 'novel', sequences: testStory.sequences, scenes: testStory.scenes }, 0);
        const scnTarget = window.computeSceneWordTarget({ book_type: 'novel', sequences: testStory.sequences, scenes: testStory.scenes }, 0, 0);
        out.lengthTargetOk = (seqPlan?.sequenceBudget > 0) && (scnTarget?.targetWords > 0);
        const rolled = window.buildRolledBackStoryState(testStory, 'acts');
        const keptLore = rolled?.nextStory?.memory?.canon_entries?.length ?? rolled?.nextStory?.lore?.length ?? 0;
        out.rollbackOk = Array.isArray(rolled?.nextStory?.acts) && rolled.nextStory.acts.length === 0 && keptLore === 1;

        // Audio Drama & Voice Resolution
        const scriptSample = 'Narrator: The bell rang.\\nMaren: [quietly] Who lit the lamp?\\nTomas: (sighs)\\nMaren: *Never mind the tide.*';
        const normScript = window.normalizeAudioDramaScriptWithReport(scriptSample);
        const parsedChunks = window.parseAudioDramaScript(normScript?.text || scriptSample);
        out.audioChunks = parsedChunks.length;
        out.audioExprOk = Boolean(window.analyzeAudioDramaExpressiveness(normScript?.text || scriptSample));
        out.voiceDesc = window.getVoiceDescriptionForCharacter({ name: 'Maren', vocal_cadence: 'Steady female alto, measured pace.' }, testStory);
        out.seedDeterministic = window.getDeterministicVoiceSeed('Maren', testStory) === window.getDeterministicVoiceSeed('Maren', testStory);
        out.sigHash = await window.computeSceneVoiceSignatureHash(scriptSample, testStory, {});
        out.cueTimelineLen = window.buildEstimatedCueTimeline(scriptSample, 12, true)?.length || 0;

        // Editorial Harness
        const constitution = window.compileAestheticConstitution(testStory);
        const harnessProse = 'Maren checked the brass lock. The iron hinges groaned against the salt wind.';
        const normScene = window.normalizeSceneToXml(0, 0, harnessProse, testStory);
        const sceneItem = { seqIdx: 0, sceneIdx: 0, sceneId: normScene.sceneId, proseText: harnessProse, normalized: normScene };
        const telemetry = window.runSceneNlpTelemetry(sceneItem, testStory, [], slopCfg);
        const harnessStory = { ...testStory, prose: { '0-0': { final: harnessProse } } };
        const fullTel = window.runFullManuscriptNlpTelemetry(harnessStory, [], slopCfg);
        const nsg = window.compileNarrativeStateGraph(harnessStory, fullTel);
        const layer0 = await window.evaluateSceneLayer0AndDivergence(nsg.sceneContracts[0], sceneItem, nsg, telemetry, null, false);
        out.harnessOk = Boolean(constitution?.xml && telemetry && nsg && layer0);

        return out;
    })()`, true);

    assert('Domain: AI Slop & Naming Audit', domainReport.slopActionable && domainReport.slopTotalHits > 0 && domainReport.nameAuditViolations > 0 && domainReport.cascadingRename === 'Mira Solis met Mira.' && domainReport.bannedCount === 2, JSON.stringify(domainReport));
    assert('Domain: XML/JSON/Markdown helpers', domainReport.xmlRoundTrip && domainReport.extractTag === 'Clock' && domainReport.extractAllTags === 2 && domainReport.circularSafe && domainReport.readerProse.length > 10, JSON.stringify(domainReport));
    assert('Domain: Lore Chunking, Partitioning & BM25', domainReport.chunkCount >= 2 && domainReport.noBrokenWords && domainReport.sectionCount >= 2 && domainReport.bm25Top === 'Brass Salt-Clock', JSON.stringify(domainReport));
    assert('Domain: GESM & Active State', domainReport.gesmOk, JSON.stringify(domainReport));
    assert('Domain: Validators, Surgical Edits, Length & Rollback', domainReport.actValid && domainReport.reviewPass === 'PASS' && domainReport.surgicalEdited.includes('cobblestone lane') && domainReport.lengthTargetOk && domainReport.rollbackOk, JSON.stringify(domainReport));
    assert('Domain: Audio Drama Parser, Voices, Seed & SigHash', domainReport.audioChunks >= 3 && domainReport.audioExprOk && Boolean(domainReport.voiceDesc) && domainReport.seedDeterministic && Boolean(domainReport.sigHash) && domainReport.cueTimelineLen > 0, JSON.stringify(domainReport));
    assert('Domain: Autonomous Editorial Harness engines', domainReport.harnessOk, JSON.stringify(domainReport));

    // 6. Mocked-LLM Pipeline, Document Extractors & MP3 Encoder
    const ioReport = await cdp.eval(`(async () => {
        const out = {};

        const prevOverride = window.__callAIOverride;
        window.__callAIOverride = async () => '<world_primer>Oakhaven tide registry canon.</world_primer>';
        try {
            const primer = await window.distillLore('Oakhaven is governed by the Tide Registry.', { storyId: 'golden_story_1' });
            out.distillOk = typeof primer === 'string' && primer.includes('Oakhaven');
        } finally {
            window.__callAIOverride = prevOverride;
        }

        const ctx = window.buildProseContext({
            storyToUse: { title: 'T', writing_mode: 'novel', cast: [{ name: 'Maren' }], acts: [{ number: 1, title: 'A1', description: 'Desc' }] },
            scene: { number: '1.1', title: 'S1', characters_present: ['Maren'], scene_type: 'PROACTIVE' },
            sequenceData: { number: 1, parent_act: 1, title: 'Seq 1' },
            s: 0,
            seq: 0,
            activeCast: [{ name: 'Maren', details: {} }]
        });
        out.proseCtxOk = typeof ctx === 'string' && ctx.length > 50;

        const txt = await window.extractDocumentText(new File(['Hello World Bible'], 'world.txt', { type: 'text/plain' }));
        const md = await window.extractDocumentText(new File(['# Lore\\nContent here'], 'lore.md', { type: 'text/markdown' }));
        const js = await window.extractDocumentText(new File([JSON.stringify({ harbor: 'Oakhaven' })], 'data.json', { type: 'application/json' }));
        const csv = await window.extractDocumentText(new File(['Name,Role\\nMaren,Archivist'], 'cast.csv', { type: 'text/csv' }));
        out.basicDocsOk = txt.includes('Hello World Bible') && md.includes('Content here') && js.includes('Oakhaven') && csv.includes('Maren');

        const JSZip = await window.ensureJSZip();
        const zip = new JSZip();
        zip.file('META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
        zip.file('OEBPS/content.opf', '<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Bible</dc:title></metadata><manifest><item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/></spine></package>');
        zip.file('OEBPS/ch1.xhtml', '<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Harbor Lore</h1><p>Salt clocks tick.</p></body></html>');
        const epubBlob = await zip.generateAsync({ type: 'blob' });
        const epubFile = new File([epubBlob], 'bible.epub', { type: 'application/epub+zip' });
        const epubText = await window.extractDocumentText(epubFile);
        out.epubOk = epubText.includes('Salt clocks tick.');

        const samples = new Float32Array(24000);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.sin((2 * Math.PI * 440 * i) / 24000) * 0.25;
        const mp3Blob = await window.encodeFloat32PcmToMp3Blob(samples, 24000, 128);
        out.mp3Type = mp3Blob?.type;
        out.mp3Size = mp3Blob?.size || 0;

        return out;
    })()`, true);

    assert('Pipeline: distillLore & buildProseContext work', ioReport.distillOk && ioReport.proseCtxOk, JSON.stringify(ioReport));
    assert('Documents: txt/md/json/csv/epub extraction work', ioReport.basicDocsOk && ioReport.epubOk, JSON.stringify(ioReport));
    assert('Audio: MP3 encoding produces valid audio/mpeg Blob', ioReport.mp3Type === 'audio/mpeg' && ioReport.mp3Size > 500, JSON.stringify(ioReport));

    // 7. Persistence & editor characterisation (story switch, autosave, scene CRUD, reset, import)
    await runPersistenceEditorSuite({ cdp, baseUrl, assert });

    // 8. Zero exceptions & zero static 404s
    assert('Zero uncaught runtime exceptions', exceptions.length === 0, exceptions.join(' | '));
    assert('Zero static asset HTTP >=400 errors', badStaticResponses.length === 0, JSON.stringify(badStaticResponses));
}
