# Usage and call costs in the log

The top of the log is a usage summary: total tokens and cost, one bar split into input, cache
write, cache read, thinking and output, and a table of the pipeline steps that used the most
(`src/views/logs/LogUsage.tsx`, sums in `src/domain/story/usageSummary.ts`). It starts closed,
as the totals line and the bar; a click on that line opens the legend and the table, and the
choice is remembered. Each finished
model call shows what it cost; how much of its prompt came from the cache is under Details in its
window. `≈ $0.076` is an estimate (tokens times a list price); a bare `$0.0041` is
the charge the provider reported. Local providers (KoboldCPP, the Claude Code and Codex
bridges) and free models show nothing. A cloud model nobody has a price for says "no price" on
its chip, and the totals line counts the calls that the cost leaves out ("+ 12 calls without
a price").

## The list keeps 250 entries, the totals keep everything

A story's log holds its newest 250 entries. Older calls are added up, one row per step and
model, in one last entry (`capLog` in `src/domain/story/logCap.ts`), so tokens, calls and cost
still cover the whole story. Their prompts and answers are gone; the line under the list says how
many calls that is. Clearing the log clears them too. Anything that lists log entries takes
`splitOlderCalls(log).listed`.

## Models and filters

Open, the summary also lists the models that ran (one chip each, with tokens and cost). The
step table gets a Model column when more than one model ran. Model chips and step rows are
filters: click one and the log below shows only the calls that match. A picked chip is filled,
a picked row is bold with a bar at its left edge, and the unpicked ones in that list go quieter.
Picks of one kind add up (two steps show both); the two kinds narrow each other (a model and a
step show that step's calls on that model).

A pick of one kind also quiets what it leaves out in the other list: pick a model and the steps
it did not run go quiet, pick a step and the models it did not use do (`usagePickState`). When
the selection has no tokens (local images or audio), the totals line counts calls instead
("9 of 49 calls") and the bar is hidden.

Only the totals line, the bar and its legend follow the selection (`72.2K tokens in 6 of 14
calls`). The chips and the rows always list everything with their own full figures, so a pick
never hides another pick. "Clear filters" sits under the totals line whenever a filter is on,
open or closed. While a filter is on, entries that are not model calls (pauses, checks)
are hidden. The token types in the legend are not filters: nearly every call has input and
output, so they would not narrow anything.

The filter is `UsageFilter` in `usageSummary.ts`; the view's state is in
`src/views/logs/useLogUsage.ts`.

## Sorting the steps

The Step, Model, Calls, Tokens and Cost headings sort the table; the same heading again flips
the direction, and an arrow marks the heading in use. It starts largest first, cut to five
steps with "Show all". Any other order lists every step, so the largest is never hidden. A
step with no cost stays last in both directions. `sortSteps()` and `nextStepSort()` are in
`usageSummary.ts`. The order is not remembered between visits.

## The log's header

`src/views/logs/LogsHeader.tsx` holds the title, the actions on the whole log and the tabs.
Clear is the leftmost action and asks once on the button itself ("Clear all 25 entries?")
before it empties the log. The tabs are All, Calls, Failed, Checks and Audio; the last three
appear only when the log has entries of their kind. All five fit one row at 390px. There is no
tab for pauses: a wait between retries only means something beside the call that caused it, and it
is still listed under All. Only Failed carries a count, capped at "99+".

What the list and the window of one entry show is in [LOG_ENTRIES.md](LOG_ENTRIES.md).

## Calls logged before costs were kept

A cost is saved on the entry when its call finishes. Entries from an older build have none, but
they do carry provider, model and token counts, so `withLogCost()` prices them when the log is
shown, at today's prices. An entry with a cost on record is never repriced.

## Where a price comes from

`estimateCallCost` in `src/services/llm/llmCallCost.ts` tries these in order:

1. **The provider's own charge.** OpenRouter returns `usage.cost` with every response. With a
   bring-your-own-key route the upstream provider's charge is added to OpenRouter's fee.
2. **The provider's model catalog**, as last fetched in Settings: OpenRouter (dollars per
   token) and nano-GPT (dollars per million, cache rates per thousand).
3. **The built-in list** in `src/config/pricing.ts`, for Anthropic, Gemini and OpenAI's image
   models.

The cost is worked out once, when the call succeeds, and saved on the log entry as `costUsd`
and `costExact`. Later price changes do not rewrite old entries.

## The sum

`promptTokens` is everything sent, cached parts included. `costOfCall`
(`src/domain/story/callCost.ts`) bills cache reads and cache writes at their own rates and the
rest as plain input. Response tokens already include thinking on every provider except Gemini,
which reports thoughts apart, so they are added there (`thinkingBilledApart`).

Not counted: failed or stopped calls (no usage is reported), embeddings, batch or fast-mode
pricing.

## Images and audio

Every image goes through `generateLoggedImage` (`src/pipeline/imageCalls.ts`), which adds an
"Image Generation" entry to the log with the tokens the provider reported. OpenAI and Gemini
image models are billed by token, so they are priced from the built-in list like text (the
image is the output). OpenRouter's own charge is used when it sends one. ComfyUI runs on this
machine and is logged with no tokens. Not priced: `gpt-image-2` and Imagen (no token price on
record), and any OpenRouter image that comes back without a charge.

Audio is logged by stage. The summary counts each synthesized line (`chunk_synthesis`) under
one step, "Audio", with the voice engine as its model ("Voice engine" when the entry does not
name one). The stages around it are not calls.

A step whose calls all ran on this machine (KoboldCPP, ComfyUI, a local voice engine) says
"Local" in the Cost column. "no price" there means a cloud call nobody has a price for, and a
`+` after a cost means that some of the step's calls are missing from it. Steps with no tokens
leave Tokens and Share blank; the totals line counts every call, with or without tokens (`isUsageCall`, `isLocalCall` in `usageSummary.ts`).

## Keeping the list current

`src/config/pricing.ts` has one row per model, in dollars per million tokens, plus
`PRICES_CHECKED_ON`, which the log shows in the tooltip. When a provider changes prices or
ships a model:

- add or edit the row from the provider's pricing page (links are at the top of the file),
- use `longPromptOver` + `long` for a higher rate on long prompts,
- use `next: { from, ... }` for a change that has been announced but not started,
- move `PRICES_CHECKED_ON`.

A model id matches its row exactly or as a dated or preview version of it
(`claude-haiku-4-5-20251001`, `gemini-3.1-pro-preview`). A sibling such as `-lite` never
matches, so a missing row shows no cost instead of a wrong one.

## Cache read and cache write

Every provider's counts are kept on the log entry as `cachedTokens` (read back from the
provider's prompt cache) and `cacheWriteTokens` (stored for later calls):

| Provider | Read | Write |
| --- | --- | --- |
| Anthropic | `cache_read_input_tokens` | `cache_creation_input_tokens` |
| OpenRouter, nano-GPT (OpenAI, DeepSeek and others) | `prompt_tokens_details.cached_tokens` | `prompt_tokens_details.cache_write_tokens` |
| Gemini | `cachedContentTokenCount` | none: implicit caching has no write step |
| Local servers (Basalt, llama.cpp `llama-server`, LM Studio, vLLM, KoboldCPP-compatible) | `prompt_tokens_details.cached_tokens`, `timings.cache_n`, `cached_tokens`, `prompt_cache_hit_tokens`, or `prompt_progress.cache` | `prompt_tokens_details.cache_write_tokens` when reported |
| Claude Code CLI bridge | `prompt_tokens_details.cached_tokens` (from `cache_read_input_tokens`) | `prompt_tokens_details.cache_write_tokens` (from `cache_creation_input_tokens`) |

A call showing neither is normal. Claude only caches a marked part of at least 512 to 4096
tokens (it depends on the model), and only the system prompt and the scene-writing prompt are
marked (see `PROMPT_CACHE_ORDER.md`). A step whose prompt is different on every call, such as
distilling one lore section after another, has nothing to read back.

## The five parts of the bar

The parts do not overlap and add up to the total: plain input is the prompt minus its cached
parts, and output is the response minus thinking wherever the provider counts thinking inside
the response (`usagePartsOf`). Steps are grouped by log name with trailing counters removed
(`stepNameOf`), so "Lore Section Distiller 22/38" and "Writing Agent (Turn 2/8)" are one row
each. The bar's colours are `--usage-*` in `src/styles/tokens.css`; they are a checked
colour-blind-safe set, so change them as a set.
