/* The only two LibreDWG functions the page can call.
 *
 * Copyright (C) 2027 PowerAMI
 * This file is part of PowerAMI DWG, licensed under the GNU General Public License, version 3.
 *
 * Both return LibreDWG's error bits, or 0. From DWG_ERR_CRITICAL (128) up, there is no output.
 * A lower code is a warning: there is output, but a damaged drawing can give broken JSON with only
 * a warning, so the caller must check it.
 *
 * After a failed read the memory is not freed, because LibreDWG can hold half-read data then. Each
 * file gets its own worker, and ending the worker frees everything.
 */
#include <stdio.h>
#include <string.h>
#include <emscripten.h>

#include "dwg.h"

/* DWG file -> LibreDWG's own JSON. */
EMSCRIPTEN_KEEPALIVE int
read_dwg (const char *in, const char *out)
{
  Dwg_Data dwg;
  int error;

  memset (&dwg, 0, sizeof dwg);
  error = dwg_read_file (in, &dwg);
  if (error >= DWG_ERR_CRITICAL)
    return error;
  remove (out);
  error |= dwg_write_json (out, &dwg);
  dwg_free (&dwg);
  return error;
}

/* DXF file -> R2000 DWG. */
EMSCRIPTEN_KEEPALIVE int
write_dwg (const char *in, const char *out)
{
  Dwg_Data dwg;
  int error;

  memset (&dwg, 0, sizeof dwg);
  error = dxf_read_file (in, &dwg);
  if (error >= DWG_ERR_CRITICAL)
    return error;
  dwg.header.version = R_2000;
  remove (out);
  error |= dwg_write_file (out, &dwg);
  dwg_free (&dwg);
  return error;
}
