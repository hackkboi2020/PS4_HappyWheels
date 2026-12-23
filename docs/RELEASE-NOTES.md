# v00.09: the game has internet again, and the game waits for Play

> Test build. Checked on a PC mock of the console; not yet run on a real PS4.

## Fixed
- **No internet, no levels (v00.08 bug).** The new settings object had the same global name (`HW_SETTINGS`) as the game's own config, which holds the site address, and replaced it. The app's settings are now `HW_PREFS`, and `scripts/check.sh` fails if any file other than `online.js` / `steam.js` assigns `HW_SETTINGS` again.
- **The animation lagged and the game could be heard under it.** The game is no longer started with the launcher. **Play** starts it (or the end of the animation, in "animation only" mode, or straight away if the launcher is off). You are not let in before the game is really up: the launcher shows what it is doing (checking for a newer game, getting the game, starting) and a second press of Play does not skip the wait.
- **A failed start is no longer a blank screen.** If the game cannot be downloaded, the launcher shows why in red and Play tries again.

## New
- **Controller and keyboard / mouse, each on or off** (Settings > Controller, and > Keyboard & Mouse). Both are on by default and work at the same time; at least one always stays on. The menus answer to either regardless.
- **Connection check.** The launcher tests the connection to totaljerkface.com a moment after it opens and says so under the menu ("connected", or "no connection: levels need the internet", with whether a copy of the game is already on the PS4). Settings > Debug has a "Test the connection" button.
- Settings > Debug: **Delete the downloaded game files** (clears the copy on the PS4 so it downloads fresh; settings and sign-in are kept).
- `hw-settings.json` has a new `input` section (`pad`, `kbm`).

## If the controller still does not move
Do this and send the result: open Settings > Debug, switch on **Input viewer**, press a button, and send a screenshot, together with the result of **Test the connection**. (With v00.08 the likely cause was that no level ever loaded, so there was nothing to drive.)

## Known issues
- The package is made by putting the new app files into your base package, so the program inside is the base's: the console's own USB keyboard and mouse support (a C++ change) is not in it. Chiaki users send only controller input anyway.
- The game's own sound can start a moment before the launcher closes once Play has been pressed.
- Not run on a real PS4 yet.

## Credits
Some menu sounds are from [UI SFX](https://github.com/romainsimon/uisfx) by Yuki Capital (audio CC0, code MIT).

---

# Earlier: v00.08: launcher, settings, keyboard & mouse, sound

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
