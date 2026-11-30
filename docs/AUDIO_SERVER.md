# Audio.cpp voice server

Audio drama needs two things on the PC: the voice models (about 28 GB) and the audio.cpp server
program that runs them. Models without the server fail every line with "not installed".

## Who installs it

| App | Server | Models |
| --- | --- | --- |
| Desktop app | Downloaded with the first voice model pack if it is missing, or from the Backends window | Backends window |
| Folder version (`Launch EllipsisProse.bat`) | `Download Audio Models.bat`, after the models | `Download Audio Models.bat` |

Both use the desktop app's installer (`desktop/lib/install.cjs`), which downloads from
[audio.cpp's own releases](https://github.com/0xShug0/audio.cpp/releases). Nothing is bundled.

## Folder version

`Download Audio Models.bat` ends by running `node scripts/setup-audiocpp.cjs`, which:

1. Does nothing if a server already exists where the bridge looks: `ELLIPSISPROSE_AUDIOCPP_DIR`,
   `AUDIOCPP_DIR` in `backends.local.cmd`, or the `audiocpp` folder.
2. Otherwise installs the latest release into `backends/audiocpp`. It tries the CUDA build when
   `nvidia-smi` works, then Vulkan, then CPU, and says which one it used.
3. Writes copies of `audiocpp/config_wave*.json` to `backends/audiocpp-configs` with model paths
   pointing at `audiocpp/models` in this folder.

`audio-studio-bridge.js` uses that server and those presets when both exist and no environment
variable overrides them. `launch.js` rewrites the presets on every launch, so a pulled change to
`audiocpp/*.json` is picked up.

Run it by hand with `node scripts/setup-audiocpp.cjs`, add `--force` to reinstall, or
`--variant cuda|vulkan|cpu` to choose the build.

## Which model files

The server only loads packages built for audio.cpp. Breeze 2 comes from
[audio-cpp/audio.cpp-gguf](https://huggingface.co/audio-cpp/audio.cpp-gguf/tree/main/Breeze-TTS-2-GGUF)
as one 5.1 GB file with the tokenizer, codec and config inside, saved to
`models/Breeze-TTS-2-GGUF/breeze-tts-2-q8_0.gguf`. A file of the same name made for another Breeze
runtime fails with `missing model package file 'config_json'`.

Before this was fixed the downloaders fetched such files into `models/breeze2`. That folder is no
longer read and can be deleted (about 9.8 GB).

## Background music

The optional ACE-Step pack and its `config_wave4_music.json` preset are described in
[BACKGROUND_MUSIC.md](BACKGROUND_MUSIC.md).

## Checked on real Windows

The CUDA install of v0.9.6 ran on a real Windows PC. The Vulkan and CPU zips are matched by pattern
and were not confirmed against a live release.
