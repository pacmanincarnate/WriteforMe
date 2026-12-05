# Portraits as reference images

When a character has a portrait, covers, scene illustrations and beat illustrations send it along with the prompt, so the person looks the same in every picture. There is no switch: it happens whenever the image provider can look at a picture and a portrait exists.

- **Who is sent:** a cover sends the main character (corner `MAIN_CHARACTER`). A scene or beat illustration sends the scene's cast, the main character first, then the other corners, then the rest, up to `MAX_IMAGE_REFERENCES` (4). Characters without a portrait are skipped. Portraits themselves are generated without references.
- **The prompt** gains one closing paragraph naming each picture ("image 1 is Mara") and saying to use it for likeness only (`withReferenceNote`).
- **OpenAI (GPT Image):** `POST /v1/images/edits`, multipart, portraits as `image[]`. A 400 or 404 falls back to the usual `/v1/images/generations` request. `dall-e-*` ids never get references.
- **OpenRouter:** one `chat/completions` request with the portraits as `image_url` parts and `modalities: ["image", "text"]`. If the model refuses or returns no image, the usual `/images` request runs without them.
- **Gemini:** portraits go as `inlineData` parts on `generateContent`. Imagen models take text only and get none.
- **ComfyUI:** unchanged, no references.
- **Log:** an image call that carried portraits lists the names under `referenceImages` in its parameters.

## Code

- `src/services/images/references.ts`: who is sent, loading, the prompt note.
- `src/services/images/openai.ts`, `providers.ts`: the requests.
- `src/hooks/useStoryImages.ts`: `callImageAPI(prompt, aspectRatio, shown)`.
- Tests: `tests/unit/image-references.test.ts`.

Not yet run against the real OpenAI, OpenRouter or Gemini APIs.
