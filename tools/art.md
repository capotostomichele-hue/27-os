# How the pictures of `web/art` were made

The pictures are in the repository, ready to use: this page is for changing one or adding another. Authors, museums and licences
are in `web/art/README.md`. The app never downloads anything from here.

Run from the project folder. The originals go to a temporary folder and stay out of the repository.

```bash
DL=$(mktemp -d); UA='Mozilla/5.0 (generic client)'
get() { curl -fsSL -A "$UA" -o "$DL/$1" "$2"; }
get sisifo.jpg     'https://upload.wikimedia.org/wikipedia/commons/3/33/Titian_-_Sisyphus_-_Madrid_-_Prado.jpg'
get achille.png    'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/bc/Achilles_and_Penthesilea_1837_CC0_from_the_Thorvaldsens_Museum_A496_white-balanced_black-bg.png/1920px-Achilles_and_Penthesilea_1837_CC0_from_the_Thorvaldsens_Museum_A496_white-balanced_black-bg.png'
get napoleone.jpg  'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4d/Napoleon_at_the_Great_St._Bernard_-_Jacques-Louis_David_-_Google_Cultural_Institute.jpg/1920px-Napoleon_at_the_Great_St._Bernard_-_Jacques-Louis_David_-_Google_Cultural_Institute.jpg'
get nietzsche.jpg  'https://upload.wikimedia.org/wikipedia/commons/2/23/Nietzsche1882.jpg'
get tu.jpg         'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b9/Caspar_David_Friedrich_-_Wanderer_above_the_sea_of_fog.jpg/1920px-Caspar_David_Friedrich_-_Wanderer_above_the_sea_of_fog.jpg'

python3 -m venv "$DL/venv" && "$DL/venv/bin/python" -m pip install --quiet pillow
P() { "$DL/venv/bin/python" -I tools/art-prep.py "$@"; }
P "$DL/sisifo.jpg"     web/art/sisifo.jpg
P "$DL/achille.png"    web/art/achille.jpg
P "$DL/napoleone.jpg"  web/art/napoleone.jpg  --box 0,0,1920,1200 --keep-red
P "$DL/nietzsche.jpg"  web/art/nietzsche.jpg
P "$DL/tu.jpg"         web/art/tu.jpg         --box 0,660,1920,1200 --darken 0.7 --fade-left 45
```

If a `thumb.wikimedia.org` address does not answer, the same path works on `upload.wikimedia.org`.

| Picture | Result |
|---|---|
| `sisifo.jpg` | 1658×1920, greyscale only |
| `achille.jpg` | 1724×1759, greyscale only |
| `napoleone.jpg` | 1920×1200, upper part; the red cloak keeps its colour |
| `nietzsche.jpg` | 1274×1700, greyscale only |
| `tu.jpg` | 1920×1200, cropped, darker, fades to black on the left where the text is |

The script tries JPEG quality 80, 78, down to 70. If the file is still over 350 KB it takes 100 px off the long side, down to
1600, and tries again at quality 70; after that it stops with an error.

`ercole.jpg` and `alessandro.jpg` are drawings: `tools/art/ercole.svg` and `tools/art/alessandro.svg`, opened in Chrome at 1920×1200 and
saved as JPEG at quality 82.

```bash
CHROME='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'; T=$(mktemp -d)
for n in ercole alessandro; do
  echo "<body style='margin:0'><img src='file://$PWD/tools/art/$n.svg' style='display:block'></body>" > "$T/$n.html"
  "$CHROME" --headless=new --user-data-dir="$T/chrome" --window-size=1920,1200 --hide-scrollbars --screenshot="$T/$n.png" "file://$T/$n.html"
  sips -s format jpeg -s formatOptions 82 "$T/$n.png" --out "web/art/$n.jpg"
done
```
