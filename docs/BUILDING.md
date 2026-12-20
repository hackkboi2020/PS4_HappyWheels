# Building the package

The app is built on a PC, in **WSL (Ubuntu)**, into a `.pkg` you install on a jailbroken PS4.
You need, once:

1. **[ps4-kit](https://github.com/iHaiDeeZ/ps4-kit)** (the OpenOrbis toolchain) in `~/ps4-kit`.
2. The build tree of **[OrbisWeb](https://github.com/iHaiDeeZ/OrbisWeb)**, whose JavaScriptCore (with
   its JIT), Skia and Mesa this project reuses (`scripts/env.sh` says where it looks).

## First time (these take a while, and are done once)

```sh
cd HappyWheels-PS4                         # the unzipped project
bash scripts/build-host-deps.sh vorbis     # the Vorbis decoder's sources
bash scripts/pack-jsc.sh                   # JavaScriptCore's objects from OrbisWeb's WebKit build
bash scripts/build-mesa.sh                 # Mesa: Zink on RADV, the ps4gl front end
```

## Every time after (this is the one to run after changing the app)

```sh
HW_VERSION=00.08 HW_KBM=1 bash scripts/build-ps4.sh
# -> out/HappyWheels-v00.08.pkg
```

- `HW_VERSION`: any number you like; the quick menu shows it. Use a higher one than the one installed.
- `HW_KBM=1`: also read a USB keyboard and mouse on the console (the mouse part is experimental).
  Leave it out and a build keeps what its tree was configured with; `HW_KBM=0` turns it off again.
- `HW_EDITION=steam`: an edition made from your own Steam copy (`HW_GAME=...`) instead of the online one.

`bash scripts/build-ps4.sh build` does only the C++, `stage` only copies the app files in, and
`pkg` only makes the package; with no argument it does all three. The first C++ build is slow: after
that only what changed is recompiled.

## Installing

Copy `out/HappyWheels-v<version>.pkg` to the PS4 and install it as any package (GoldHEN's package
installer, or Remote Package Installer). Installing a newer version over the old one keeps your
progress and settings in `/data/HappyWheels/`.

## Testing without a PS4

`scripts/build-host-deps.sh`, `scripts/build-host.sh` and `scripts/run-host.sh` build and run the same
runtime on the PC, headless, with `scripts/net-mock.py` standing in for the website.

## If it stops

The log of each build is in `logs/ps4-<version>.log`. The most common stop is a missing `~/ps4-kit` or
OrbisWeb build tree: the first lines of the log say which.
