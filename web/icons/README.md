# Icons

- Almost all of them are [Ionicons](https://ionic.io/ionicons) 8.1.1, filled style, MIT licence (`LICENSE-ionicons.txt`).
- `corsa` is `run_fill` of [MingCute](https://github.com/mingcute-design/mingcute-icons) 2.9.72, Apache 2.0 (`LICENSE-mingcute.txt`).
- The five faces `umore-*` are from [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) 1.1.348, MIT (`LICENSE-fluent.txt`).
- The crowns, the medal, the pill, the ruler, the bowl, the window and the logos of the apps are [Phosphor Icons](https://phosphoricons.com) 2.1.1, MIT
  (`LICENSE-phosphor.txt`).
- The chapter icons (`cap-*`) and the laurel trophy come from [game-icons.net](https://game-icons.net), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
  (`LICENSE-game-icons.txt`). The black background was removed and the colour comes from the CSS. Icon made by Delapouite:
  `trofeo-alloro` (`laurels-trophy`). Icons made by Lorc:
  `cap-sisifo` (`stone-sphere`), `cap-achille` (`crested-helmet`), `cap-ercole` (`lion`), `cap-alessandro` (`horse-head`),
  `cap-napoleone` (`eagle-emblem`), `cap-nietzsche` (`star-swirl`), `cap-tu` (`boot-prints`).

`tools/icons.py` lists which icon is behind each name and makes the files again from the official packages. Two things change from the originals:
the side, scaled to 256, and the few Ionicons drawn with strokes, which become filled shapes.

After changing an icon run `node tools/build-icons.js`: it writes `web/icon-data.js` and `phone/web/icon-data.js`.
The app and brand logos in `app-*` belong to their owners and only name the apps in the Schermo tab.
