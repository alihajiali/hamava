# Third-party notices

The MIT license in `LICENSE` covers Hamava's application source. It does not
relicense third-party software, fonts, or the separately executed media tools.

## Electron

Electron is distributed under the MIT license. Its Chromium and Node.js
components have additional notices included in the Electron distribution.

- Source: https://github.com/electron/electron
- License: https://github.com/electron/electron/blob/main/LICENSE

## FFmpeg and FFprobe

Hamava starts these tools as separate executables. They retain their own
licenses. The `ffmpeg-static` package is GPL-3.0-or-later; its downloaded builds
can include GPL-enabled codecs. The FFprobe installer wrapper is LGPL-2.1;
the executable's actual build configuration determines its additional terms.
Do not treat these binaries as MIT-licensed Hamava code.

- Installer and pinned binary release: https://github.com/eugeneware/ffmpeg-static/tree/b6.1.1
- Binary release assets, platform README and license files: https://github.com/eugeneware/ffmpeg-static/releases/tag/b6.1.1
- Windows x86 (32-bit) uses the last available upstream binary, b6.0: https://github.com/eugeneware/ffmpeg-static/releases/tag/b6.0
- FFprobe installer and platform packages: https://github.com/SavageCore/node-ffprobe-installer
- FFmpeg source and licensing information: https://ffmpeg.org/download.html and https://ffmpeg.org/legal.html
- GPL v3 text: https://www.gnu.org/licenses/gpl-3.0.txt

Inspect `ffmpeg -version` and `ffprobe -version` for the exact build
configuration of an installed package. The installer-provided README/license
files are retained alongside the tools when supplied by upstream.

## Fonts

- Inter — https://github.com/rsms/inter — SIL Open Font License 1.1.
- Estedad — https://github.com/aminabedi68/Estedad — SIL Open Font License 1.1.

The full font license files are bundled in `assets/fonts/` next to the fonts.

## Other JavaScript dependencies

Package versions and dependency trees are locked in `gui/package-lock.json`.
Their upstream license and notice files remain within their packages.
