## Hamava 0.0.3

### What's new

- **HTTP proxy support:** route Studio and Live traffic through your proxy.
  Enter an address and optional username/password in **More settings → Network**,
  or paste a full proxy URL. Connection settings are saved with local encryption.
- **Continuous activity logs:** read the full report in one scrollable view.
  New messages follow automatically; scrolling up preserves your reading position.
- **macOS launch fix:** rebuilt app bundles and included media tools have valid
  ad-hoc signatures and Electron runtime entitlements. Apple Silicon DMG installation,
  GUI startup and media processing were tested locally. macOS installers are also
  checked during builds.
- **Clearer English and Persian guides:** download, dubbing modes, voice options
  and connection settings are explained for everyday use.

### Choose your download

- **Windows x64:** Intel/AMD 64-bit; setup or portable EXE.
- **Windows ia32:** 32-bit Windows x86.
- **Windows arm64:** Windows 11 on ARM; included media tools use x64 emulation.
- **macOS arm64:** Apple Silicon (M series); DMG or ZIP.
- **macOS x64:** Intel Macs; DMG or ZIP.
- **Linux x64 / arm64:** AppImage, DEB or TAR.GZ.
- **Linux armv7l:** 32-bit ARMv7 TAR.GZ.

Windows builds are unsigned. macOS builds use ad-hoc signing and are not
notarized by Apple; the operating system may still request confirmation on
first launch. This release does not provide a verified publisher identity.

Verify downloads against `SHA256SUMS.txt`. Dubbing requires internet access,
a Gemini API key and available model quota. API usage may be billed by Google.
The application source is MIT licensed; bundled media tools and fonts retain
their upstream licenses.

### فارسی

- پشتیبانی از پروکسی HTTP با نام کاربری و رمز، برای Studio و Live؛ از بخش
  **تنظیمات بیشتر ← شبکه** قابل تنظیم است و اطلاعات ورود رمزگذاری می‌شوند.
- نمایش پیوستهٔ گزارش فعالیت با اسکرول، دنبال‌کردن پیام‌های جدید و حفظ موقعیت مطالعه.
- اصلاح امضای بستهٔ مک و ابزارهای همراه؛ نصب از DMG و اجرای برنامه روی
  Apple Silicon آزمایش شد. این امضای محلی جایگزین تأیید رسمی اپل نیست.
- بازنویسی راهنمای فارسی و انگلیسی با تمرکز بر استفاده از محصول.
