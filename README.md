<div align="center">

# Hamava · هم‌آوا

**Give your video a new voice.**

A desktop dubbing studio built with Electron and JavaScript. Translate and
voice your videos with Gemini, keep the original picture, and pick up where
you left off if processing stops.

[![Desktop builds](https://github.com/alihajiali/hamava/actions/workflows/build-release.yml/badge.svg)](https://github.com/alihajiali/hamava/actions/workflows/build-release.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-6fbdab.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/alihajiali/hamava)](https://github.com/alihajiali/hamava/releases/latest)

[Download](https://github.com/alihajiali/hamava/releases/latest) ·
[فارسی](README.fa.md) ·
[Report a bug](https://github.com/alihajiali/hamava/issues) ·
[Release notes](CHANGELOG.md)

![Hamava desktop interface in English and dark mode](docs/images/hamava-dark.png)

</div>

## What it does

- **Two dubbing modes.** Live translates directly from audio and optional video
  frames. Studio TTS first writes a timed translation, then generates speech.
- **Flexible target languages.** Choose a common language or enter a language
  name and BCP-47 code. Actual coverage depends on the selected Gemini model.
- **Audio that fits.** Silence-aware chunking, measured speech durations,
  restrained tempo adjustment, and optional narration condensation.
- **Resumable jobs.** Completed chunks and segments are cached by source and
  settings. A stopped job can resume without regenerating completed audio.
- **Useful exports.** Dubbed MP4, external and embedded subtitles, and optional
  script/study notes. The original video stream is copied when compatible
  with MP4.
- **A compact workspace.** English and Persian, LTR/RTL layout, dark/light
  themes, tabbed settings, and paginated logs. English and dark mode are the defaults.

The packaged desktop app includes its media tools. End users do **not** need
to install Python, Node.js, npm, or FFmpeg.

## Download

Get an installer or archive from [Releases](https://github.com/alihajiali/hamava/releases).
Choose the file matching your operating system and CPU:

| Operating system | CPU / asset suffix | Downloads | Notes |
| --- | --- | --- | --- |
| Windows | `x64` | Setup EXE, portable EXE | Intel / AMD 64-bit |
| Windows | `ia32` | Setup EXE, portable EXE | 32-bit x86; Electron 43 is the final series |
| Windows | `arm64` | Setup EXE, portable EXE | Windows 11 ARM; native app with x64-emulated media tools |
| macOS | `x64` | DMG, ZIP | Intel Macs |
| macOS | `arm64` | DMG, ZIP | Apple Silicon |
| Linux | `x64` | AppImage, DEB, TAR.GZ | Intel / AMD 64-bit |
| Linux | `arm64` | AppImage, DEB, TAR.GZ | 64-bit ARM |
| Linux | `armv7l` | TAR.GZ | 32-bit ARMv7; cross-built, media checks use QEMU |

This matrix covers the supported Electron desktop architectures used by the
project, **not every CPU ever made**. RISC-V, PowerPC, s390x, and 32-bit macOS
are not release targets. Electron 43 ends 32-bit Windows/ARM Linux support
when that release series reaches end of life in January 2027.

Each tagged release includes `SHA256SUMS.txt`. For example:

```sh
# macOS / Linux, from the download directory
shasum -a 256 -c SHA256SUMS.txt
```

Only downloaded files can be checked; missing files listed in the manifest
will be reported. Current community builds are unsigned; code signing and
macOS notarization require maintainer certificates and are not configured.

## First run

1. Open Hamava and enter your **Gemini API key** from Google AI Studio.
2. Choose a video, target language, and Live or Studio mode.
3. Set the output folder if you do not want files beside the source.
4. Start dubbing. Use **Activity** for diagnostics or **Stop** to interrupt safely.

Your API key is encrypted with Electron `safeStorage` and stored in the OS
application-data directory. It is not written to job caches or command-line
arguments. You can replace or delete it from the API-key dialog.

You need internet access and access to the chosen models in your Gemini
account and region. Google may charge for API usage. Model names are editable
in **More settings**; the included defaults are not a guarantee of account access.

## Live or Studio?

| | Live | Studio TTS |
| --- | --- | --- |
| Workflow | Audio/video → translated speech | Audio/video → timed script → speech |
| Best fit | A direct dubbing workflow | More control over scripted narration |
| Voice style | Selected voice plus delivery instructions | Selected/designed voice plus speech metadata |
| Subtitles | Output speech transcription | Generated narration text |

**Automatic voice style** chooses a preset with broadly similar vocal delivery
and applies a style cue. It does **not** clone the speaker's identity or
promise a perceptual match. Exact voice replication is a separate, optional
TTS workflow requiring the speaker's recorded consent and compatible API access.

## Privacy and local files

- Audio/video is sent to Google's Gemini service for dubbing. This is not an
  offline translation engine.
- Studio uploads analysis clips to the Files API and requests deletion after
  use. Cleanup is best effort if a connection fails.
- Resume caches contain transcripts, analysis clips and generated audio in
  the application's data directory. They can contain sensitive material.
- Changing the source or processing settings produces a separate cache key.
- The final video is written through a temporary file before replacing a prior
  output. Output replacement requires confirmation.

## Run from source

Use Node.js **22+** and npm. From the repository:

```sh
cd gui
npm ci
npm start
```

FFmpeg and FFprobe are downloaded by npm's media dependencies. Their executable
permissions and basic operation are checked after installation and before startup.
If a media-tool download was interrupted:

```sh
npm run repair:media
```

For development on **Windows ARM64**, install x64 media dependencies with
`npm_config_arch=x64` and `npm_config_cpu=x64`. The release workflow does this
explicitly; Windows runs these two tools through x64 emulation.

Useful commands, from `gui/`:

```sh
npm run check             # syntax and UI bindings
npm test                  # unit and FFmpeg integration tests; no API charges
npm run test:ui           # Electron UI, languages, themes, no-scroll layouts
npm run test:network      # Chromium transport against a local test server
npm run check:connection  # unauthenticated reachability check; no API key sent
npm run pack              # unpacked application for this machine
npm run dist              # installers/archives for this machine
```

`test:ui` and `test:network` require a desktop session, or Xvfb on Linux.

## Automated builds and releases

Every branch push and pull request runs validation and the eight-target package
matrix. Finished packages are also kept as workflow artifacts for **14 days**.

Every successful push to `main` (or manual run on `main`) automatically
publishes a new GitHub Release with all installers, archives and
`SHA256SUMS.txt`. The latest stable release's patch number increases by one:
`0.0.1 → 0.0.2`. Its tag style is preserved, including an optional `v` prefix.
With no previous stable release, the package version is used.

The chosen version is applied to package metadata before building, so installer
names and the application version match the release. No version commit or
manual tag is needed. Update `RELEASE_NOTES.md` before pushing when needed.
Main-branch runs are serialized to prevent version collisions. Rerunning the
same released commit reuses its release and replaces its assets. Other branches
and pull requests only build artifacts. The release is published only after all
eight target packages succeed, using the built-in `GITHUB_TOKEN`.

Architecture definitions live in [the build matrix](.github/build-targets.json),
packaging in [electron-builder.yml](gui/electron-builder.yml), and automation in
[the workflow](.github/workflows/build-release.yml). Native packaged-runtime
checks run on supported host runners. ARMv7 is cross-packaged and does not run
an Electron UI smoke test in CI.

## Repository layout

```text
gui/                 Electron app and JavaScript dubbing engine
  engine/            Gemini, media, timing, caching and platform adapters
  assets/            Bundled fonts, font licenses and visual assets
  scripts/           Local checks, packaging and release utilities
  tests/             Unit/integration tests
cli/                 Earlier Python CLI; not required or shipped by the desktop app
.github/             Build matrix and GitHub Actions workflow
```

## Troubleshooting

- **`fetch failed` / network errors:** retry with your normal network/VPN/proxy.
  Studio uses Chromium's system networking; Activity shows the failing phase
  and connection code. HTTP 401/403/404 usually needs a key, account, model, or
  region correction rather than reinstalling FFmpeg.
- **Audio does not fit:** keep condensation enabled and review the maximum
  tempo setting. The app uses measured output durations and refuses to cut
  speech just to finish a video.
- **Input codec cannot be copied to MP4:** convert the source into a compatible
  MP4 first. Hamava preserves the original video stream rather than silently
  re-encoding it.
- **No release assets yet:** the build matrix must complete successfully before
  the automatic release is published. Other branch builds are under Actions artifacts.

## License

Hamava application source: [MIT](LICENSE).
Bundled FFmpeg/FFprobe, Electron and fonts retain their upstream terms; see
[third-party notices](THIRD_PARTY_NOTICES.md). In particular, the media binaries
must not be treated as MIT-licensed application code.
