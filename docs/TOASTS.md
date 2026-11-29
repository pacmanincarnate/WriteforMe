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
  that repeats (new lore after every scene) does not bring it back.
- They are not shown in the Reading Room.
- Waiting toasts stack above the passing toast and do not take its slot, so progress messages
  during a long run do not push them away.

## Which toasts wait

Use `goTo` only when the author must do something on another screen. A result ("Scene saved"),
progress ("Cooling down...") or a failure with nothing to do elsewhere stays a passing toast.

| Toast | Opens |
| --- | --- |
| New lore waiting for review | `lore` |
| Autopilot paused: no Story Arc; Story Arc comes next after setup | `dashboard` |
| Autopilot paused: sequences not woven; acts or sequences missing | `structure` |
| A scene may give away a secret early | `logs` |
| No written scene yet (editorial harness, illustration) | `writer` |
| KoboldCPP not reachable when Autopilot starts | `settings` |

An Autopilot pause on a failed scene has no screen to fix it on, so it is a passing toast with
`durationMs: 0`: it stays until dismissed or until the next toast.

The imported-book card has its own Read / Listen buttons and is not part of this.
