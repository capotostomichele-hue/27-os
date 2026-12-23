# Icons

- Almost all of them are [Phosphor Icons](https://phosphoricons.com) 2.1.1, "fill" style, MIT licence (`LICENSE-phosphor.txt`).
  `tools/phosphor.py` lists which Phosphor icon is behind each name. `umore-5` is Phosphor's `smiley` with an open mouth,
  `progetto` is drawn here.
- The chapter icons (`cap-*`) and the laurel trophy come from [game-icons.net](https://game-icons.net), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
  (`LICENSE-game-icons.txt`). The black background was removed and the colour comes from the CSS. Icon made by Delapouite:
  `trofeo-alloro` (`laurels-trophy`). Icons made by Lorc:
  `cap-sisifo` (`stone-sphere`), `cap-achille` (`crested-helmet`), `cap-ercole` (`lion`), `cap-alessandro` (`horse-head`),
  `cap-napoleone` (`eagle-emblem`), `cap-nietzsche` (`star-swirl`), `cap-tu` (`boot-prints`).

After changing an icon run `node tools/build-icons.js`: it writes `web/icon-data.js` and `phone/web/icon-data.js`.
The app and brand logos in `app-*` belong to their owners and only name the apps in the Schermo tab.
