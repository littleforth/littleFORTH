// colours.js - the sidebar icons' colours, by meaning: the agreed palette (the mockups'
// "Colour palette" page). media/palette.css gives the same meanings to the panels
// (--m-kernel, --m-block, ...). Code names a meaning here, never a colour:
// test/palette.test.js fails on 'littleforth.<colour>' anywhere but this file, and
// checks each meaning here against palette.css.
'use strict';
const T = c => `littleforth.${c}`;
const C = {
  // memory, as on the Map: the Words view's groups
  kernel: T('blue'), block: T('teal'), yours: T('amber'),
  // the palette's "Sidebar icons"
  view: T('blue'),          // Overview, Pins, Memory; the documents
  scope: T('amber'),        // the Scope
  example: T('amber'),      // example files: yours to copy
  probe: T('orange'),       // the probe's tools: Debug, Profile
  notebook: T('violet'),    // notebooks
  danger: T('red'),         // SAVE, Reset, Flash firmware; the connection lost
  live: T('green'),         // the board, connected
};
// the profiler's editor shading (a decoration takes no theme colour): --m-heat-hi, dark theme
C.HEAT_RGB = '232, 135, 58';
module.exports = C;
