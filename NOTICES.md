# Notices

Everything in this repo is under the GNU General Public License, version 3 (see `LICENSE`), and comes
with no warranty. The browser build in `libredwg/dist` also contains:

| Part | License | Source |
| --- | --- | --- |
| LibreDWG | GPL-3.0-or-later | <https://github.com/LibreDWG/libredwg> |
| jsmn | MIT, © 2010 Serge A. Zaitsev | <https://github.com/zserge/jsmn> |
| zlib | zlib license, © 1995-2026 Jean-loup Gailly and Mark Adler | <https://github.com/madler/zlib> |
| Emscripten runtime | MIT or University of Illinois/NCSA, © the Emscripten authors | <https://github.com/emscripten-core/emscripten> |
| musl libc, in the Emscripten runtime | MIT, © 2005-2020 Rich Felker, et al. | <https://musl.libc.org> |

The exact versions are in `libredwg/versions.env`. Each release attaches the exact LibreDWG source.

The page also uses these fonts, served from its own address, under the SIL Open Font License 1.1
(<https://openfontlicense.org>):

| Font | Copyright | Source |
| --- | --- | --- |
| Inter | © The Inter Project Authors | <https://github.com/rsms/inter> |
| Inter Tight | © The Inter Project Authors | <https://github.com/rsms/inter> |
| Geist Mono | © The Geist Project Authors | <https://github.com/vercel/geist-font> |

The viewer draws CAD fonts with `src/viewer/simplex.lff`, the Roman Simplex font of
[LibreCAD](https://github.com/LibreCAD/LibreCAD), marked public domain and GPL v2 or later. Its
letters are the Hershey Fonts, originally created by Dr. A. V. Hershey at the U.S. National Bureau of
Standards, with more letters by Rallaz.

The empty drawing in `src/write/template.dxf` was made with [ezdxf](https://github.com/mozman/ezdxf) (MIT,
© Manfred Moitzi) and then edited. The tests use [ACadSharp](https://github.com/DomCR/ACadSharp) (MIT), which is not part of
the page.
