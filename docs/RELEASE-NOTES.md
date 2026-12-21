# v00.08: launcher, settings, keyboard & mouse, sound

> Test build. Checked on a PC mock of the console; not yet run on a real PS4.

## New
- **Launcher** with an animated start-up (title letters drop and bounce, a wheel rolls through) and a menu: Play, Settings, Controls, Account, Quit. Any button skips the animation.
- **Settings screen** (F2, or the quick menu): Video, Controller, Keyboard & Mouse, Account, Interface, Debug, About. It animates in, tabs slide, and every action has a sound.
- **Key binder** for controller and keyboard/mouse: two inputs per action, conflicts move the bind, reset per row or all.
- **Keyboard and mouse support** everywhere the controller works. USB keyboard typing goes straight into the game's text fields. Needs the build flag `HW_KBM=1`; the mouse part is experimental.
- **Account**: save your username and have the login fields filled in. The password is stored only if you switch that on (plain text).
- **Resolution**: render scale 1x to 2x, applied after a restart.
- **Debug tools**: input viewer, frame-time graph, resolution info, input logging. F3 toggles the readouts.
- **Sound**: the wheel's trip uses a car pass-by recording, the menus play real key taps and switch clicks. A new *Sound set* setting picks between Keys and switches, Mechanical, Rubber, Organic, Minimal and Made by the app. Volume, menu sounds and start-up sound toggles. Your own `.ogg` / `.mp3` files in `/data/HappyWheels/sounds/` override any sound.
- Docs: new `docs/BUILDING.md`, updated README and `docs/DESIGN.md`. New checks (`scripts/check.sh`) and GitHub workflows.

## Known issues
- The package is made by putting the new app files into the v00.07 package, so the program inside is still v00.07's: the console's own USB keyboard and mouse support (a C++ change) is not in it. Controllers, the launcher, settings, sounds and the account tools are.
- The PS4 mouse code is a guess at the console's data format and may not work.
- Render scale is untested against the real game. Chiaki's re-encoding also softens the picture; raise Chiaki's resolution and bitrate.
- Autofill may not recognise the game's login fields; use the "Type saved username/password" actions in Settings > Account.

## Credits
Some menu sounds are from [UI SFX](https://github.com/romainsimon/uisfx) by Yuki Capital (audio CC0, code MIT).
