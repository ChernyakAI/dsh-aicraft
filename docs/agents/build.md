<!--
FILE: plugin/docs/agents/build.md
DESCRIPTION: Build and package the plugin in its supported development environment
-->
# Building AICraft from source

Use Node.js 24.22.3 or later in the 24.x line, or Node.js 26.13.1 or later. Use pnpm 11.28.5. This build targets DSH 0.3.0-rc.2. You do not need a separate DSH checkout.

The public Git package already contains ready `lib/` files for installation. Use this guide when an independent source build is requested.

From the root of the public repository, run:

```sh
pnpm install --frozen-lockfile
pnpm run package "<output-directory>"
```

Replace `<output-directory>` with an output directory appropriate to the user's request. The pack command checks types, builds the plugin and packages the installable files. Source README images are omitted from the archive; the source documents are restored after packaging, including on failure. On failure, stop dependent actions and report the cause.

Check the archive and the presence of `LICENSE`, `THIRD_PARTY_NOTICES.md` and `THIRD_PARTY_NOTICES.en.md`. Compute SHA-256 for this local build and save its own `SHA256SUMS` alongside it; do not use the published release checksum as its expected hash. See [archive verification](install.md#archive-verification) for the separate release and local-build checks. Keep Russian and English user documentation synchronized. Agent guides in `docs/agents/` are English only.

Building leaves `lib/`, `.build/`, and installed dependencies. Afterwards, remove only temporary files you created that are no longer needed; preserve source code, other people's changes, and the finished package.

Report the archive and checksum paths and the check results. Installing, publishing, and restarting DSH are outside the build task unless the user separately requested them.
