# Toasts

A toast is the small message at the bottom of the page. There are two kinds.

- **Passing.** Says what just happened and goes away by itself (3.5 seconds, 5 for an error). A
  newer one replaces it.
- **Waiting.** Says something the author has to act on somewhere else. It stays until the author
  clicks it, dismisses it, or opens that screen another way. Clicking it opens the screen.

## Making a toast wait

Pass the view id as `goTo`:

```ts
ctx.showToast('3 lore items to review', 'info', { goTo: 'lore' });
```

That is all a caller does. The toast shows the screen's name from `VIEW_LABELS`, so the message
should not name the screen or tell the author which button to press. Keep it to a few words: it
shares a row with the screen name.

Rules the store (`src/stores/useUiStore.ts`) applies:

- If the author is already on that view, the toast is a passing one.
- One waiting toast per view. A newer one for the same view replaces the older where it sits, so
  a message with a count should give the total, not the latest addition.
- At most three wait at once. To make room the oldest that is not an error is dropped.
- Opening the view by any route removes its toast. Switching story removes them all.
- A dismissed toast is not raised again for that view until the view has been opened, so a step
  that repeats (new lore after every scene) does not bring it back. An error is always raised, because
  it answers something the author just did, and so is a message with `isRunEnd`, which says that
  an Autopilot run is over.
- `settings` opens on the model service and its key, whichever tab was open last.
- They are not shown in the Reading Room, except those with `isRunEnd`.
- A passing toast is shown over a reader that is open; waiting ones stay under it.
- Waiting toasts stack above the passing toast and do not take its slot, so progress messages
  during a long run do not push them away.

## Which toasts wait

Use `goTo` only when the author must do something on another screen. A result ("Scene saved"),
or a failure with nothing to do elsewhere stays a passing toast.

| Toast | Opens |
| --- | --- |
| New lore waiting for review | `lore` |
| Story Arc comes next after setup | `dashboard` |
| Acts or sequences missing | `structure` |
| Autopilot finished the story | `reader` |
| Autopilot finished the story but polishing failed | `editorial` |
| A key, an account or a model was refused: for a step, for Autopilot, or for a call that a step goes on without | `settings` |
| Autopilot has no key | `settings` |
| A scene may give away a secret early | `logs` |
| No written scene yet (editorial harness, illustration) | `writer` |
| KoboldCPP not reachable when Autopilot starts | `settings` |

Any other end of an Autopilot run has no screen to fix it on, so it is a passing toast with
`durationMs: 0`: it stays until dismissed or until the next toast.

## Wording

A toast is read while the author is doing something else, so it is one line in the words of the story.

- Say what became of the work, not what the code did: "The story was not copied: the disk is full",
  not "Failed to duplicate story". "Scene 1.2 is written", not "Prose generated successfully!".
- When a call to a service failed, the reason comes from `problemInWords(error)`: "OpenRouter
  refused the key", "KoboldCPP is not running". It reads as the end of a sentence. The error itself
  is not reworded where it is thrown: retries go by its text, and the Author's Log keeps it as it
  came. For a voice use `recordingProblem(error, backend)`.
- Name things as the screens do: scene, text, beat, cast, world, check. No names from the code
  (tier, gate, agent, prompt, patch), no ids, no file formats the author did not choose.
- No exclamation mark, no "please". One sentence has no full stop. Names go in “curly quotes”.
- A question (`requestConfirm`) asks for the act in its title, says in its text what is lost, and
  repeats the verb on its button. A second button that deletes something takes
  `isSecondaryDestructive`, which puts it far left. Closing a question changes nothing.
- A run says one thing, at its end. What runs meanwhile is in the header and in Live Progress, and
  what a check found is in the Author's Log, so a step raises no toast of its own.
- `window.alert` and `window.confirm` are not used.

`tests/unit/notice-wording.test.ts` reads every toast, question and running step in `src` and fails
on a line that breaks these rules.

The imported-book card has its own Read / Listen buttons and is not part of this.
