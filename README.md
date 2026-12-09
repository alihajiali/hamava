<div align="center">

# Hamava · هم‌آوا

**Your video. A new language.**

Dub your videos into another language with synchronized speech and subtitles,
in one desktop workspace.

[Download Hamava](https://github.com/alihajiali/hamava/releases/latest) ·
[فارسی](README.fa.md) ·
[Report a problem](https://github.com/alihajiali/hamava/issues)

![Hamava desktop workspace](docs/images/hamava-dark.png)

</div>

## From video to dubbed video

Choose a video, pick your target language, and start dubbing. Hamava combines
translation, voice generation and timing, then saves a dubbed MP4 with your
original picture. Bring lessons, talks and other spoken videos to an audience
in another language.

## What you can do

- **Dub into your chosen language.** Pick a common language or add your own.
  Language availability depends on the selected Gemini model.
- **Choose how the voice sounds.** Use automatic voice-style matching for a
  delivery broadly similar to the source, or choose a voice yourself.
- **Keep speech in sync.** Natural pauses guide processing, and narration can
  be shortened when it needs to fit the video's timing.
- **Resume interrupted work.** Completed sections are saved locally and reused
  when you continue with the same video and settings.
- **Connect through an HTTP proxy.** Save your proxy address in Network
  settings and switch it on or off for both Live and Studio.
- **Export more than a video.** Save subtitles and optional script or study
  notes alongside your dubbed MP4.
- **Make yourself at home.** Switch between English and Persian, dark and light
  themes. Your language and appearance preferences are remembered.

## Get started

1. [Download Hamava](https://github.com/alihajiali/hamava/releases/latest)
   for your computer and open it.
2. Enter your **Gemini API key** on first launch.
3. Select a video, target language and dubbing mode.
4. Choose where to save the result and start dubbing.

The desktop download includes its media tools. No separate Python, Node.js or
FFmpeg installation is required. Dubbing requires an internet connection and a
Gemini API key with access to the selected models. Google may charge for API usage.

## Live or Studio?

| Mode | How it works | Choose it for |
| --- | --- | --- |
| **Live** | Turns source audio and optional video frames directly into translated speech. | A direct dubbing workflow. |
| **Studio TTS** | Creates a timed translation first, then generates narration. | A script-based narration workflow. |

Automatic voice-style matching selects a voice and delivery with similar
general characteristics; it does not reproduce the speaker's exact voice.
Optional voice replication is available in Studio TTS with the speaker's
recorded consent and compatible API access. Voice similarity is not guaranteed.

## Choose your download

| Your computer | Download |
| --- | --- |
| Windows with an Intel or AMD 64-bit processor | Windows `x64` — installer or portable app |
| Windows 11 on ARM | Windows `arm64` |
| 32-bit Windows | Windows `ia32` |
| Mac with Apple Silicon (M series) | macOS `arm64` — DMG or ZIP |
| Mac with an Intel processor | macOS `x64` — DMG or ZIP |
| Linux with an Intel or AMD 64-bit processor | Linux `x64` — AppImage, DEB or TAR.GZ |
| Linux on ARM | Linux `arm64`, or `armv7l` for 32-bit ARMv7 |

Find the files on the [Releases page](https://github.com/alihajiali/hamava/releases/latest).
Windows builds are unsigned. macOS builds use ad-hoc signing and are not
notarized by Apple, so your operating system may still request confirmation. Windows ARM requires Windows 11 and uses x64 emulation for
the included media tools.

## HTTP proxy

Open **More settings → Network**, enter an address such as
`http://127.0.0.1:8080`, enable **Use HTTP proxy**, then save. Both Studio
requests and Live connections use that proxy. Turn it off and save to connect
directly. Your choice is remembered after restarting the app. Stop any running
job before changing it. Enter optional username and password fields, or paste a full proxy URL such as
`http://user:password@host:8080`. Login details are encrypted on your device.

## Your key and your videos

Your API key is stored locally in encrypted form. You can change or remove it
from the API-key settings.

Audio and video are sent to Google's Gemini service for dubbing; translation
requires an internet connection. Local resume data can include clips,
transcripts and generated audio. Uploaded analysis files are requested to be
deleted after use, though a connection failure can prevent cleanup.

## Need help?

- **Connection or model error:** check your internet connection, API key and
  access to the selected model. Open Activity for the failing step.
- **Narration is too long:** enable narration condensation in settings so
  the translation can fit the available time.
- **Video format error:** try a compatible MP4 source. Some video codecs
  cannot be preserved in an MP4 output.

For other issues, [report a problem](https://github.com/alihajiali/hamava/issues)
with your operating system and the relevant Activity message. Remove your API
key and private content before sharing logs.

## License and contributing

Hamava's application source is [MIT licensed](LICENSE). Included media tools
and fonts have their own [licenses](THIRD_PARTY_NOTICES.md).
To work on Hamava, see the [development guide](docs/DEVELOPMENT.md).
