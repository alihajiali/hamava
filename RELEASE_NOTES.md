## Hamava 1.0.0

The first public release of Hamava: a multilingual desktop dubbing studio
powered by Gemini, with Live and Studio TTS modes.

### Highlights

- No separate Python, Node.js or FFmpeg installation for desktop users.
- Resumable processing, synchronized audio, subtitles and notes.
- English and Persian UI; dark mode and English are the defaults.
- Automatic general voice-style matching. Exact replication requires recorded consent.
- API keys are encrypted locally; media is processed by Google's Gemini service.

### Choose your download

- **Windows x64:** Intel/AMD 64-bit. `setup.exe` or `portable.exe`.
- **Windows ia32:** 32-bit Windows x86 (Electron 43 is the final supported series).
- **Windows arm64:** Windows 11 on ARM. The app is ARM64; FFmpeg/FFprobe run through x64 emulation.
- **macOS x64:** Intel Macs. DMG or ZIP.
- **macOS arm64:** Apple Silicon. DMG or ZIP.
- **Linux x64 / arm64:** AppImage, DEB or TAR.GZ.
- **Linux armv7l:** 32-bit ARMv7 TAR.GZ; cross-packaged with media checks under QEMU.

These are unsigned community builds. Windows SmartScreen and macOS Gatekeeper
may show publisher warnings. Signing/notarization is not configured in this release.

Verify downloads against `SHA256SUMS.txt`. Internet access, a Gemini API key
and model availability in your account/region are required for dubbing; API
usage may be billed by Google.

The application source is MIT licensed. Bundled media tools and fonts retain
their upstream licenses; see `THIRD_PARTY_NOTICES.md` in the repository and app.
