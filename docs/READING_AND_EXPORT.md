# Reading Room and EPUB

A story can be read while it is still being written. Both the Reading Room and the EPUB show the text there is and never present a chapter without text as if it had some.

## Where the Reading Room opens

`readingStart` in `src/domain/story/readerStart.ts` decides, and only from the story and the saved place:

1. The saved place, if that chapter has text.
2. Otherwise the last scene with text before it.
3. Otherwise the first scene with text.

The scene picked in the studio does not count. A caller that wants one scene passes it: `enterReaderMode(sequence, scene)`. The Bookshelf passes the story it is opening (`enterReaderMode(null, null, { id, story })`), because the app has not switched to it yet.

`saveReadingProgress` ignores a chapter without text, so it never becomes the saved place or gets a tick in the contents.

The contents open at the chapter being read, with the last search cleared. While they are open, page keys do nothing and Escape closes them. On a phone each row and each listen button is a thumb high.

## Where the text stops

`ReaderUnwritten` is the one page for this, in both reading modes. While a step runs it names the step ("Writing scene 1.5"). Otherwise it has one button to the screen that writes what comes next, from `nextOutlineStep`. "The end" appears only when that step is `done`.

Turning pages stops on the first chapter without text once. From there it goes to the next chapter that has some. Scroll mode has only text on its page, so `readerScrollTarget` in `src/hooks/readerScrollTarget.ts` sends a chapter without text to the end of it.

The page's button sits inside the tap zones of page mode, so it needs `relative z-20`; without it a tap turns the controls on and off instead. A test that calls `.click()` does not notice, so click it in a browser.

## EPUB

`buildStoryEpubBlob` in `src/services/export/epubExport.ts` makes one file for two uses:

- **Reading copy:** cover, title page, acts and chapters with text. A chapter is a sequence, with the number it has in the Reading Room; the contents list its scenes under it when there are two or more. Names come from `actHeading`, `sequenceTitle` and `chapterHeading` in `src/domain/story/partTitles.ts`.
- **Archive:** `META-INF/story.json` holds the whole story, with images and audio beside it. Import restores the story from it.

"EPUB with cast and lore" sets `appendix: true`. It adds the cast sheets and lore after the last chapter and links the first mention of each. The plain EPUB leaves them out because they give the story away; its archive part is the same. The file name carries `Cast_and_Lore`, so the two can be told apart.

Pages are XML, not HTML: start one with `XHTML_OPEN` and pass generated HTML through `toXhtml`. A named entity such as `&bull;` makes the page unreadable. To check a file, run EPUBCheck on it (`pip install epubcheck`); `tests/unit/epub-contents.test.ts` covers the links and names.
