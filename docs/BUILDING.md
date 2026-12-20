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

## Building from GitHub (Actions)

GitHub's own servers can't build the package: it needs the toolchain above, which lives on your PC. So the
workflow **Build the package (your own PC)** runs on a *self-hosted runner*: a small program you start on that
PC, which takes the job from GitHub, builds with your tools, and sends the `.pkg` back.

One time, in the WSL (Ubuntu) terminal of the PC that has ps4-kit and the OrbisWeb tree:
1. On GitHub: the repo's **Settings > Actions > Runners > New self-hosted runner**, choose **Linux**.
2. Copy the commands it shows into the WSL terminal one by one (download, `./config.sh ...`). Press Enter
   at the questions to keep the defaults.
3. Start it with `./run.sh` and leave that window open. It prints "Listening for Jobs" when it is ready.

Every build: **Actions > Build the package (your own PC) > Run workflow**, then fill in:
- **version**: for example `00.08`.
- **kbm**: tick it for USB keyboard and mouse on the console.
- **release**: tick it to also publish the package as a release; it appears on the repo's **Releases** tab
  with `docs/RELEASE-NOTES.md` as its text. Leave it unticked to only get the file (the run's page has it,
  under *Artifacts*, for a week).
- **prerelease**: tick it to mark that release as a pre-release.

The run page shows the five steps. Step 3 is the long one; its log prints lines like
`>>> Compiling [###############----------]  60%  (120 of 200 steps)` every few percent. If a run says
"Waiting for a runner to pick up this job", the runner is not running: start `./run.sh` and it begins.

The package icon is `docs/images/icon0.png` (a wheel) unless you set `HW_ICON=/path/icon.png` or have the
Steam copy at `HW_GAME`.

## Testing without a PS4

`scripts/build-host-deps.sh`, `scripts/build-host.sh` and `scripts/run-host.sh` build and run the same
runtime on the PC, headless, with `scripts/net-mock.py` standing in for the website.

## If it stops

The log of each build is in `logs/ps4-<version>.log`. The most common stop is a missing `~/ps4-kit` or
OrbisWeb build tree: the first lines of the log say which.
