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

## Not yet run on real Windows

The install has only run against a fake release server. The names of audio.cpp's Windows CUDA
and Vulkan zips are matched by pattern and were not confirmed against a live release.
