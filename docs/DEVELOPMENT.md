# Development guide

For installation and product features, see the [product README](../README.md).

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

Architecture definitions live in [the build matrix](../.github/build-targets.json),
packaging in [electron-builder.yml](../gui/electron-builder.yml), and automation in
[the workflow](../.github/workflows/build-release.yml). Native packaged-runtime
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


See also the [desktop implementation guide](../gui/README.md).
