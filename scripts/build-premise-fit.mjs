#!/usr/bin/env node
/**
 * Judges which hooks and moods suit each Story Ideas sub-genre and writes src/config/premiseFit.json.
 * The app only reads that file; it never makes these calls itself.
 *
 *   OPENROUTER_API_KEY=... node scripts/build-premise-fit.mjs          judge only what the table lacks
 *   OPENROUTER_API_KEY=... node scripts/build-premise-fit.mjs --all    judge everything again (about $0.40)
 *   node scripts/build-premise-fit.mjs --check                         list what is not judged yet, no calls
 *
 * Run it after adding or rewording a sub-genre, hook or mood. A reworded hook keeps its motif, so
 * give it a new motif or use --all. Sends only the app's own lists. See docs/STORY_IDEAS.md.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformWithEsbuild } from 'vite';

const CONFIG_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/config');
const TABLE_PATH = path.join(CONFIG_DIR, 'premiseFit.json');
const ENDPOINT = 'https://openrouter.ai/api/v1/decisions';
// A pair is judged by both models and the two answers are averaged, so one model's blind spot cannot drop it alone.
const MODELS = ['liquid/d1.3-ultra', 'typesafe/jev-1.16'];
const HOOK_MIN = 0.45;
const MOOD_MIN = 0.3;
const QUESTIONS_PER_REQUEST = 120;
const PARALLEL_REQUESTS = 16;
const ATTEMPTS = 5;

async function importConfig(name) {
    const file = path.join(CONFIG_DIR, name);
    const { code } = await transformWithEsbuild(fs.readFileSync(file, 'utf8'), file, { sourcemap: false });
    return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}

async function ask(model, state, questions, apiKey) {
    let problem = '';
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
        if (attempt) await new Promise((resolve) => setTimeout(resolve, 1500 * 2 ** (attempt - 1)));
        try {
            const response = await fetch(ENDPOINT, {
                method: 'POST',
                headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ model, state, questions, provider: { zdr: true } })
            });
            const body = await response.json();
            if (body.answers) return { answers: body.answers, cost: body.usage?.cost ?? 0 };
            problem = `${response.status} ${JSON.stringify(body).slice(0, 200)}`;
        } catch (error) {
            problem = String(error);
        }
    }
    throw new Error(`${model} gave no answer for "${state}": ${problem}`);
}

const isMisfit = (bits, index) => ((parseInt(bits[index >> 2] ?? '0', 16) >> (index & 3)) & 1) === 1;

function toBits(flags) {
    let bits = '';
    for (let i = 0; i < flags.length; i += 4) {
        bits += flags.slice(i, i + 4).reduce((sum, flag, bit) => sum | (flag ? 1 << bit : 0), 0).toString(16);
    }
    return bits;
}

async function main() {
    const redoAll = process.argv.includes('--all');
    const { PREMISE_GENRES, PREMISE_MOODS } = await importConfig('premiseTaxonomy.ts');
    const { PREMISE_HOOKS } = await importConfig('premiseHooks.ts');
    const subGenres = PREMISE_GENRES.flatMap(([genre, raw]) => raw.split('|').map((name) => ({ name, genre })));
    const hooks = PREMISE_HOOKS.map(([text, , , , motif]) => ({ text, motif }));
    const moods = PREMISE_MOODS.map(([name]) => name);
    const old =
        redoAll || !fs.existsSync(TABLE_PATH)
            ? { hooks: [], moods: [], misfits: {} }
            : JSON.parse(fs.readFileSync(TABLE_PATH, 'utf8'));

    const requests = [];
    const rows = subGenres.map(({ name, genre }) => {
        const [oldHookBits, oldMoodBits] = old.misfits[name]?.split(':') ?? [];
        const known = (bits, index) => (bits !== undefined && index >= 0 ? isMisfit(bits, index) : null);
        const row = {
            name,
            hooks: hooks.map(({ motif }) => known(oldHookBits, old.hooks.indexOf(motif))),
            moods: moods.map((mood) => known(oldMoodBits, old.moods.indexOf(mood)))
        };
        const wanted = [
            ...hooks.map(({ text }, index) => ({
                list: 'hooks',
                index,
                min: HOOK_MIN,
                text: `Would this situation belong naturally in a ${name} book, with nothing in it that contradicts that setting or that kind of story? Situation: ${text}.`
            })),
            ...moods.map((mood, index) => ({
                list: 'moods',
                index,
                min: MOOD_MIN,
                text: `Is a ${mood.toLowerCase()} mood right for a ${name} book, or at least a believable choice for one?`
            }))
        ].filter(({ list, index }) => row[list][index] === null);
        for (let i = 0; i < wanted.length; i += QUESTIONS_PER_REQUEST) {
            requests.push({ row, state: `Kind of book: ${name} (${genre}).`, asked: wanted.slice(i, i + QUESTIONS_PER_REQUEST) });
        }
        return row;
    });

    const pairs = requests.reduce((sum, { asked }) => sum + asked.length, 0);
    console.log(`${pairs} pairs to judge in ${requests.length * MODELS.length} requests.`);
    if (process.argv.includes('--check')) return;
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (pairs && !apiKey) throw new Error('Set OPENROUTER_API_KEY to judge them.');

    let cost = 0;
    const judge = async ({ row, state, asked }) => {
        const questions = Object.fromEntries(asked.map(({ text }, i) => [`q${i}`, { type: 'noul', instructions: text }]));
        const results = await Promise.all(MODELS.map((model) => ask(model, state, questions, apiKey)));
        asked.forEach(({ list, index, min }, i) => {
            const scores = results.map(({ answers }) => answers[`q${i}`]?.noul).filter((score) => typeof score === 'number');
            if (!scores.length) throw new Error(`Both models refused "${asked[i].text}"`);
            row[list][index] = scores.reduce((sum, score) => sum + score, 0) / scores.length < min;
        });
        cost += results.reduce((sum, result) => sum + result.cost, 0);
    };
    const queue = [...requests];
    const worker = async () => {
        while (queue.length) await judge(queue.shift());
    };
    await Promise.all(Array.from({ length: PARALLEL_REQUESTS }, worker));

    const lines = rows.map((row) => `    ${JSON.stringify(row.name)}: "${toBits(row.hooks)}:${toBits(row.moods)}"`);
    const table = `{
  "hooks": ${JSON.stringify(hooks.map(({ motif }) => motif))},
  "moods": ${JSON.stringify(moods)},
  "misfits": {
${lines.join(',\n')}
  }
}
`;
    fs.writeFileSync(TABLE_PATH, table);
    console.log(`Wrote ${path.relative(process.cwd(), TABLE_PATH)}. Cost: $${cost.toFixed(4)}.`);
}

main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
