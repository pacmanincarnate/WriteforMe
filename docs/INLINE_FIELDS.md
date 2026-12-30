# Inline fields

A value of a few words is edited where it sits, not in the full-screen editor.

`InlineChoiceField` (`src/components/common/InlineChoiceField.tsx`) shows the value as a button. Clicking it turns it into a text box with a list under it. Picking from the list, pressing Enter or clicking away saves. Escape cancels. An empty or unchanged value is not saved.

| Prop | Use |
| --- | --- |
| `options` | The list to pick from, each with a `hint` under it where the word alone does not say enough. Leave out for plain text. |
| `allowCustom` | `true` (default): any text is accepted and the list narrows while typing. `false`: only a listed value can be saved. |
| `allowEmpty` | The field can be cleared by saving it empty. |
| `renderResting` | Draws the resting value yourself and gives you the function that starts editing. For a value whose click already does something, such as a scene title that opens the scene. |
| `inputMode` | `numeric` for a number. |
| `className` | How the resting value looks (a heading, a tag). |

## Where it is used

On a character:

- **Name**, in the title of the reader (`ReaderTitleField`).

The rest are on the reader's Profile tab (`CharacterFacts.tsx`):

- **Role**: free text with the suggestions in `STORY_ROLE_PRESETS` (`src/config/castPresets.ts`). Existing roles such as "Student" stay as they are.
- **Part in the dilemma**: closed list, `CORNER_ROLE_OPTIONS`, each with a `hint` on what the part is. The pipeline reads the stored values (`MAIN_CHARACTER`, `THE_CHALLENGER`, ...), so the page shows a label and saves the value.
- **Also called**: plain text, names with commas between them. It can be cleared.
- **Alive or dead**: closed list. See `docs/DEAD_CHARACTER_CHECK.md`.

On a scene:

- **Scene title** on the scene's page, and on scene rows through the pencil (clicking the title there opens the scene reader).
- **Point of view** on scene rows, in the scene reader and on the scene's page: free text, with the scene's characters first and then the rest of the cast as suggestions. It can be cleared.
- **Setting** in the same places: plain text. It can be cleared.
- **Before and after**, **Since the last scene** and **Who is there** in the reader and on the scene's page (`SceneFacts`). Add offers the cast and takes any name.

A scene row leaves out a point of view or setting that is not set, and on a phone the two are plain text: a tap there opens the scene reader, which edits both at a size a thumb can hit.

Longer fields (backstory, what someone wants, a scene's objective, how a voice sounds) still open the full editor.

## Adding one

Render `InlineChoiceField` with the current value and save in `onCommit`. Put a list that more than one screen needs in `src/config`.

## Role stays a label

A model asked for a character's `<role>` often answers with a paragraph. `withShortRole`
(`src/domain/cast/role.ts`) keeps `role` to a few words and moves the paragraph to the
character's `summary`. It runs where characters are created (story setup, characters spawned
mid-story, directives), when a role is saved from the reader, and when a saved story is opened, so
older stories are repaired on load.

## Long text is read in the reader

The opposite case: an interview, a character sheet or a backstory is too long for a card. See
`docs/CAST_PAGE.md`.
