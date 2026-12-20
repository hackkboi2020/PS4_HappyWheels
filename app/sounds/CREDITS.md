# Sounds

- `uisfx/`: cues from the *mechanical*, *rubber*, *organic* and *minimal* packs of
  [UI SFX](https://github.com/romainsimon/uisfx) by Yuki Capital (audio CC0 1.0, see
  `uisfx/LICENSE-AUDIO`; code MIT).
- `recorded/` (not in the repository, see `.gitignore`): your own recordings. `pass.ogg` is the
  car pass-by used for the wheel crossing in the start-up animation; `key1.ogg` to `key5.ogg` are
  single key presses cut from a soft keyboard recording. They come from stock-sound previews:
  check the licence they came with before publishing a package that contains them.
- Everything else (landings, settle, swish, roll) is made by `app/sfx.js` when the app starts.

`sets.json` says which file plays for which cue in each "Sound set" (Settings > Interface > Sound).
