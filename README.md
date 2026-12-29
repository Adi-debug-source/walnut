<div align="center">

# Walnut

**A record player for the music already on your computer. Free, no account, nothing to install.**<br>
Pick your music folder and your albums stand up on walnut shelves. Click one and it plays.

[![licence: MIT](https://img.shields.io/badge/licence-MIT-6f4e37)](LICENSE)
[![no account, no install](https://img.shields.io/badge/no%20account-no%20install-5c6371)](#how-to-use-it)
[![uploads: none](https://img.shields.io/badge/uploads-none-5c6371)](#privacy)

**[Play it in your browser](https://adi-debug-source.github.io/walnut/)** · **[Download it](https://github.com/Adi-debug-source/walnut/releases/latest/download/Walnut.html)**

[How to use it](#how-to-use-it) · [What it reads](#what-it-reads) · [Privacy](#privacy) · [Browsers](#browsers) · [Keys](#keys) · [How it works](#how-it-works)

</div>

![A wall of album covers on walnut shelves, then a sleeve flying to the player as the record slides out and the arm swings over](docs/walnut.webp)

I made this for myself, and I open it from my Dock. Your albums stand up as covers on walnut shelves. Click a sleeve and it flies to the player, the record slides out, the arm swings over, and the sound starts the moment the needle lands. You can lift the arm and drop it somewhere else on the record. The gaps between tracks are the real ones, matched to each track's length. There is a crackle switch if you want it. When a record ends, it stops.

I am giving it away because I would rather people used it than paid for it.

## How to use it

Two ways. Open the live page, or download one file and open it offline.

- **The live page:** https://adi-debug-source.github.io/walnut/
- **Offline:** [download `Walnut.html`](https://github.com/Adi-debug-source/walnut/releases/latest/download/Walnut.html) and open it in your browser. It is one file and behaves the same.

Either way, press U or click anywhere to pick the folder your music is in. Your albums appear on the shelves, and you click one to play it.

No music files? Click 'Borrow a few made-up records' on the opening screen. There are five, with tunes made in code, so do not expect a hit. Press U whenever you want to swap them for your own.

It is made for a computer screen. I have not tested it on a phone, or on Windows or Linux yet.

## What it reads

- Plays MP3 and M4A files (also `.m4b` and `.mp4` audio).
- Titles, artists, years and covers come from the tags inside the files.
- No tags? The title comes from the file name, and the album and artist from the folders around it (`Artist/Album/01 Title.mp3`). A record with no cover inside the file gets a plain sleeve with its name on it. It does not look for a separate `cover.jpg` in the folder.
- Files bought with copy protection (`.m4p`) are not read. Streaming services do not work with it: it needs files on disk.

## Privacy

Nothing is uploaded. The page reads your files in the browser, on your own computer. It opens the folder read only and never changes, moves or deletes anything in it. Once the page itself has loaded, it makes no network requests at all.

## Browsers

Chrome, Edge and other browsers built on Chromium remember which folder you picked and ask your permission again on the next visit: press U, then Allow.

Firefox and Safari cannot remember a folder, so you pick it each time. Firefox also asks whether you want to 'upload' the files. That is just its word for a page being handed some files. Nothing leaves your computer.

| Browser | Remembers your folder | Tested |
|---|---|---|
| Chrome, Edge, other Chromium | Yes, asks your permission again each visit | In Chrome and Helium on a Mac |
| Firefox | No, you pick it each visit | In Firefox 162 on a Mac |
| Safari | No, you pick it each visit | In Safari on macOS 27 |

## Keys

On the wall:

- **U** pick a folder
- **arrows** move along the wall
- **Enter** play the chosen record
- **Space** play or pause
- **[** and **]** previous and next track
- **R** switch between the wall and the record
- **Esc** back to the wall
- **C** crackle

On the record, the arrows do something different: left and right skip 5 seconds, up and down change the volume.

## How it works

Plain HTML, CSS and JavaScript, no libraries. The wood, the record and the tonearm were rendered in Blender or drawn in code. `node build.js` packs the source files and the five borrowed records into the one `index.html` you can download, and `node --test` runs the tests. The invented records come from `demo/make_demo.py`.

Everything in the recording at the top is invented: the artists, the covers (drawn in code) and the music (made in code). None of it is real.

## Licence

[MIT](LICENSE), apart from the Yellowtail font in `font/`, which is by Astigmatic and under the [Apache licence](font/LICENSE.txt). Made by [Aditya Kumar](https://github.com/Adi-debug-source), who also makes [Tokenmeter](https://github.com/Adi-debug-source/tokenmeter), [Bytemeter](https://github.com/Adi-debug-source/bytemeter) and [Off Limits](https://github.com/Adi-debug-source/off-limits).
