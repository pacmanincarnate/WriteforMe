# How long a book comes out

The author picks a length on New Story: a book type, or any number from 1,000 words. The number is
kept as `target_word_count` and is never raised.

## From words to scenes

Each sequence of the story form gets its share of the words. `computeSequenceLengthPlan` turns the
share into a number of scenes and a length for each, and steers later sequences when earlier ones
ran long or short.

- A scene is asked for at about 1,500 words. Models write about 15% more than they are asked, so
  the plan counts with that (`biasRatio`, measured again from the scenes already written).
- A book type asks for a least number of scenes in a sequence, and the climax for four. That holds
  only while the sequence has the words for them (`sequenceSceneFloor`): 6,000 words in eight
  sequences is eight short scenes, not twenty-five long ones.
- When even the fewest scenes would overrun a sequence, the scenes get shorter instead, down to 200
  words.
- When the outline picks the story form, it is offered only forms with at most one sequence for
  every 1,000 words, and always the ones with up to five (`formsForLength`).

A form the author picks is kept whatever the length.

## Where the code is

- `src/domain/story/bookLengthSpecs.ts`: the numbers, `storyTargetWords`, `sequenceSceneFloor`.
- `src/domain/story/novelLengthCalculator.ts`: the plan for a sequence.
- `src/domain/story/sceneWordTargetPlanner.ts`: the length of one scene, and what the prompts say.
- `src/views/setup/WordCountField.tsx`: the number on New Story.
- `tests/unit/story-length.test.tsx` writes whole books from 3,000 to 200,000 words with a stand-in
  for the model and checks that they end within a fifth of the target.
