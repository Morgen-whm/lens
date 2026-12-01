# Lens

**Reverse · Image · Video** — a Chrome extension that turns images and videos on the web into reusable AI prompts, then generates new images or applies the style to your own product.

> "Lens" is a working name. The final store name will be chosen before Chrome Web Store submission.

## Features

- **Image reverse**: hover an image → Reverse → breakdown (subject, composition, camera, lighting, color, texture, style), color palette, and a detailed prompt
- **Video reverse**: hover a video, upload a file, or paste a public YouTube link → shot list + one condensed video prompt
- **Generate / remake**: GPT-Image, Nano Banana, Seedream, FLUX, Kling and more; apply any style to your own product photos; palette and pose references
- **Library**: prompt variations, batch list (up to 30), keyword library with on-page text capture, inspiration deck, prompt library, palette book, saved works, full history, backup / restore
- **Providers**: APIMart relay, Google (Gemini API) and OpenAI — bring your own key; keys and data stay in the browser
- **UI**: English and Chinese

## Repository layout

| Path | What |
| --- | --- |
| `extension/` | The extension (Manifest V3). Load this folder in `chrome://extensions` → Developer mode → Load unpacked |
| `docs/使用说明.md` | User guide (Chinese) |
| `store-assets/` | Chrome Web Store screenshots (draft) and the scripts that produce them |
| `tests/` | Mock API server (`mock.py`) and Playwright end-to-end scripts |

## Notes

- `extension/manifest.json` contains a public `key` so the unpacked extension keeps a stable ID. **Remove the `key` field before uploading to the Chrome Web Store.** The matching private key is never committed.
- Tests expect Google Chrome and Playwright; paths inside the scripts point at the original dev machine and may need adjusting.
