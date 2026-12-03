/*
 * The loading screen: Gilt, on a stone wall.
 *
 * A dark wall of fieldstone, a gilt frame round the screen with filigree in its corners, and in the middle a
 * medallion with the Hearth icon in it, its fire not yet lit. A wisp of gold light rides the medallion's ring; the
 * ring turns gold behind it and fades again just before it comes round. Under it, HEARTH, a gilt rule, "The fire is
 * being lit" and three diamonds.
 *
 * When Hearth is ready: the lap closes and the whole ring stays gold, the wisp leaves it and drops into the dark
 * fireplace, the fire and the candle catch, and the ring opens outward past the edges of the screen with the app
 * inside it.
 *
 * One file for both places it is drawn: the app's own loading screen (public/index.html) and the phone's
 * boot.html, shown out of the APK while the server wakes. The phone draws first and hands over with #lit; the
 * wisp's place on the ring comes from the clock, not from when each page started, so the app's copy picks it up
 * exactly where the phone's left it.
 *
 * The wall is drawn once per size onto a canvas; everything else is a little SVG moved by one transform a frame.
 * With reduced motion asked for, the hearth is shown lit and still and fades.
 *
 *   HearthFire.light(el, { lit })   start it; lit = it has already been going (the phone's copy)
 *   HearthFire.part()               finish and open; resolves when it is gone
 *   HearthFire.RISE_MS              how long it goes round, at least, before it may open
 */
(function () {
  "use strict";

  const RISE_MS = 2000;
  const LAP_MS = 2800;
  // The ending, in ms from when part() is called. Each step starts as the one before it is finishing.
  const CLOSE_MS = 420;                       // the lap closes: the whole ring stays gold
  const DIVE_AT = 240, DIVE_MS = 560;         // the wisp leaves the ring and drops into the fireplace
  const LIGHT_AT = 760, LIGHT_MS = 460;       // the fire and the candle catch
  const OPEN_AT = 1320, OPEN_MS = 760;        // the ring opens past the edges with the app inside

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeIn = (t) => t * t;
  const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const NS = "http://www.w3.org/2000/svg";

  // The Hearth icon (mobile/android/icon/gen_icon.py), as SVG. Paths marked hf-L are the light: the fire, the
  // embers, the glow on the stone and the candle's flame. They start at nothing, so the hearth begins cold.
  const ICON = "<defs><clipPath id=\"hfc0\"><path d=\"M40,22 L68,22 L72,32 L80,42 L80,74 L77,80 L31,80 L28,74 L28,42 L36,32 Z\"/></clipPath></defs><path d=\"M40,22 L68,22 L72,32 L80,42 L80,74 L77,80 L31,80 L28,74 L28,42 L36,32 Z\" fill=\"#3F3124\"/><g transform=\"rotate(0 0 0)\" clip-path=\"url(#hfc0)\"><path d=\"M26.4,23 L34.6,23 A1.4,1.4 0 0 1 36,24.4 L36,27.6 A1.4,1.4 0 0 1 34.6,29 L26.4,29 A1.4,1.4 0 0 1 25,27.6 L25,24.4 A1.4,1.4 0 0 1 26.4,23 Z\" fill=\"#9A7E60\"/><path d=\"M38.4,23 L46.6,23 A1.4,1.4 0 0 1 48,24.4 L48,27.6 A1.4,1.4 0 0 1 46.6,29 L38.4,29 A1.4,1.4 0 0 1 37,27.6 L37,24.4 A1.4,1.4 0 0 1 38.4,23 Z\" fill=\"#8A6E52\"/><path d=\"M50.4,23 L58.6,23 A1.4,1.4 0 0 1 60,24.4 L60,27.6 A1.4,1.4 0 0 1 58.6,29 L50.4,29 A1.4,1.4 0 0 1 49,27.6 L49,24.4 A1.4,1.4 0 0 1 50.4,23 Z\" fill=\"#A88B69\"/><path d=\"M62.4,23 L70.6,23 A1.4,1.4 0 0 1 72,24.4 L72,27.6 A1.4,1.4 0 0 1 70.6,29 L62.4,29 A1.4,1.4 0 0 1 61,27.6 L61,24.4 A1.4,1.4 0 0 1 62.4,23 Z\" fill=\"#7E6448\"/><path d=\"M74.4,23 L82.6,23 A1.4,1.4 0 0 1 84,24.4 L84,27.6 A1.4,1.4 0 0 1 82.6,29 L74.4,29 A1.4,1.4 0 0 1 73,27.6 L73,24.4 A1.4,1.4 0 0 1 74.4,23 Z\" fill=\"#937A5C\"/><path d=\"M20.4,30 L28.6,30 A1.4,1.4 0 0 1 30,31.4 L30,34.6 A1.4,1.4 0 0 1 28.6,36 L20.4,36 A1.4,1.4 0 0 1 19,34.6 L19,31.4 A1.4,1.4 0 0 1 20.4,30 Z\" fill=\"#9A7E60\"/><path d=\"M32.4,30 L40.6,30 A1.4,1.4 0 0 1 42,31.4 L42,34.6 A1.4,1.4 0 0 1 40.6,36 L32.4,36 A1.4,1.4 0 0 1 31,34.6 L31,31.4 A1.4,1.4 0 0 1 32.4,30 Z\" fill=\"#8A6E52\"/><path d=\"M44.4,30 L52.6,30 A1.4,1.4 0 0 1 54,31.4 L54,34.6 A1.4,1.4 0 0 1 52.6,36 L44.4,36 A1.4,1.4 0 0 1 43,34.6 L43,31.4 A1.4,1.4 0 0 1 44.4,30 Z\" fill=\"#A88B69\"/><path d=\"M56.4,30 L64.6,30 A1.4,1.4 0 0 1 66,31.4 L66,34.6 A1.4,1.4 0 0 1 64.6,36 L56.4,36 A1.4,1.4 0 0 1 55,34.6 L55,31.4 A1.4,1.4 0 0 1 56.4,30 Z\" fill=\"#7E6448\"/><path d=\"M68.4,30 L76.6,30 A1.4,1.4 0 0 1 78,31.4 L78,34.6 A1.4,1.4 0 0 1 76.6,36 L68.4,36 A1.4,1.4 0 0 1 67,34.6 L67,31.4 A1.4,1.4 0 0 1 68.4,30 Z\" fill=\"#937A5C\"/><path d=\"M80.4,30 L88.6,30 A1.4,1.4 0 0 1 90,31.4 L90,34.6 A1.4,1.4 0 0 1 88.6,36 L80.4,36 A1.4,1.4 0 0 1 79,34.6 L79,31.4 A1.4,1.4 0 0 1 80.4,30 Z\" fill=\"#9A7E60\"/><path d=\"M26.4,37 L34.6,37 A1.4,1.4 0 0 1 36,38.4 L36,41.6 A1.4,1.4 0 0 1 34.6,43 L26.4,43 A1.4,1.4 0 0 1 25,41.6 L25,38.4 A1.4,1.4 0 0 1 26.4,37 Z\" fill=\"#8A6E52\"/><path d=\"M38.4,37 L46.6,37 A1.4,1.4 0 0 1 48,38.4 L48,41.6 A1.4,1.4 0 0 1 46.6,43 L38.4,43 A1.4,1.4 0 0 1 37,41.6 L37,38.4 A1.4,1.4 0 0 1 38.4,37 Z\" fill=\"#A88B69\"/><path d=\"M50.4,37 L58.6,37 A1.4,1.4 0 0 1 60,38.4 L60,41.6 A1.4,1.4 0 0 1 58.6,43 L50.4,43 A1.4,1.4 0 0 1 49,41.6 L49,38.4 A1.4,1.4 0 0 1 50.4,37 Z\" fill=\"#7E6448\"/><path d=\"M62.4,37 L70.6,37 A1.4,1.4 0 0 1 72,38.4 L72,41.6 A1.4,1.4 0 0 1 70.6,43 L62.4,43 A1.4,1.4 0 0 1 61,41.6 L61,38.4 A1.4,1.4 0 0 1 62.4,37 Z\" fill=\"#937A5C\"/><path d=\"M74.4,37 L82.6,37 A1.4,1.4 0 0 1 84,38.4 L84,41.6 A1.4,1.4 0 0 1 82.6,43 L74.4,43 A1.4,1.4 0 0 1 73,41.6 L73,38.4 A1.4,1.4 0 0 1 74.4,37 Z\" fill=\"#9A7E60\"/><path d=\"M20.4,44 L28.6,44 A1.4,1.4 0 0 1 30,45.4 L30,48.6 A1.4,1.4 0 0 1 28.6,50 L20.4,50 A1.4,1.4 0 0 1 19,48.6 L19,45.4 A1.4,1.4 0 0 1 20.4,44 Z\" fill=\"#8A6E52\"/><path d=\"M32.4,44 L40.6,44 A1.4,1.4 0 0 1 42,45.4 L42,48.6 A1.4,1.4 0 0 1 40.6,50 L32.4,50 A1.4,1.4 0 0 1 31,48.6 L31,45.4 A1.4,1.4 0 0 1 32.4,44 Z\" fill=\"#A88B69\"/><path d=\"M44.4,44 L52.6,44 A1.4,1.4 0 0 1 54,45.4 L54,48.6 A1.4,1.4 0 0 1 52.6,50 L44.4,50 A1.4,1.4 0 0 1 43,48.6 L43,45.4 A1.4,1.4 0 0 1 44.4,44 Z\" fill=\"#7E6448\"/><path d=\"M56.4,44 L64.6,44 A1.4,1.4 0 0 1 66,45.4 L66,48.6 A1.4,1.4 0 0 1 64.6,50 L56.4,50 A1.4,1.4 0 0 1 55,48.6 L55,45.4 A1.4,1.4 0 0 1 56.4,44 Z\" fill=\"#937A5C\"/><path d=\"M68.4,44 L76.6,44 A1.4,1.4 0 0 1 78,45.4 L78,48.6 A1.4,1.4 0 0 1 76.6,50 L68.4,50 A1.4,1.4 0 0 1 67,48.6 L67,45.4 A1.4,1.4 0 0 1 68.4,44 Z\" fill=\"#9A7E60\"/><path d=\"M80.4,44 L88.6,44 A1.4,1.4 0 0 1 90,45.4 L90,48.6 A1.4,1.4 0 0 1 88.6,50 L80.4,50 A1.4,1.4 0 0 1 79,48.6 L79,45.4 A1.4,1.4 0 0 1 80.4,44 Z\" fill=\"#8A6E52\"/><path d=\"M26.4,51 L34.6,51 A1.4,1.4 0 0 1 36,52.4 L36,55.6 A1.4,1.4 0 0 1 34.6,57 L26.4,57 A1.4,1.4 0 0 1 25,55.6 L25,52.4 A1.4,1.4 0 0 1 26.4,51 Z\" fill=\"#A88B69\"/><path d=\"M38.4,51 L46.6,51 A1.4,1.4 0 0 1 48,52.4 L48,55.6 A1.4,1.4 0 0 1 46.6,57 L38.4,57 A1.4,1.4 0 0 1 37,55.6 L37,52.4 A1.4,1.4 0 0 1 38.4,51 Z\" fill=\"#7E6448\"/><path d=\"M50.4,51 L58.6,51 A1.4,1.4 0 0 1 60,52.4 L60,55.6 A1.4,1.4 0 0 1 58.6,57 L50.4,57 A1.4,1.4 0 0 1 49,55.6 L49,52.4 A1.4,1.4 0 0 1 50.4,51 Z\" fill=\"#937A5C\"/><path d=\"M62.4,51 L70.6,51 A1.4,1.4 0 0 1 72,52.4 L72,55.6 A1.4,1.4 0 0 1 70.6,57 L62.4,57 A1.4,1.4 0 0 1 61,55.6 L61,52.4 A1.4,1.4 0 0 1 62.4,51 Z\" fill=\"#9A7E60\"/><path d=\"M74.4,51 L82.6,51 A1.4,1.4 0 0 1 84,52.4 L84,55.6 A1.4,1.4 0 0 1 82.6,57 L74.4,57 A1.4,1.4 0 0 1 73,55.6 L73,52.4 A1.4,1.4 0 0 1 74.4,51 Z\" fill=\"#8A6E52\"/><path d=\"M20.4,58 L28.6,58 A1.4,1.4 0 0 1 30,59.4 L30,62.6 A1.4,1.4 0 0 1 28.6,64 L20.4,64 A1.4,1.4 0 0 1 19,62.6 L19,59.4 A1.4,1.4 0 0 1 20.4,58 Z\" fill=\"#A88B69\"/><path d=\"M32.4,58 L40.6,58 A1.4,1.4 0 0 1 42,59.4 L42,62.6 A1.4,1.4 0 0 1 40.6,64 L32.4,64 A1.4,1.4 0 0 1 31,62.6 L31,59.4 A1.4,1.4 0 0 1 32.4,58 Z\" fill=\"#7E6448\"/><path d=\"M68.4,58 L76.6,58 A1.4,1.4 0 0 1 78,59.4 L78,62.6 A1.4,1.4 0 0 1 76.6,64 L68.4,64 A1.4,1.4 0 0 1 67,62.6 L67,59.4 A1.4,1.4 0 0 1 68.4,58 Z\" fill=\"#937A5C\"/><path d=\"M80.4,58 L88.6,58 A1.4,1.4 0 0 1 90,59.4 L90,62.6 A1.4,1.4 0 0 1 88.6,64 L80.4,64 A1.4,1.4 0 0 1 79,62.6 L79,59.4 A1.4,1.4 0 0 1 80.4,58 Z\" fill=\"#9A7E60\"/><path d=\"M26.4,65 L34.6,65 A1.4,1.4 0 0 1 36,66.4 L36,69.6 A1.4,1.4 0 0 1 34.6,71 L26.4,71 A1.4,1.4 0 0 1 25,69.6 L25,66.4 A1.4,1.4 0 0 1 26.4,65 Z\" fill=\"#8A6E52\"/><path d=\"M74.4,65 L82.6,65 A1.4,1.4 0 0 1 84,66.4 L84,69.6 A1.4,1.4 0 0 1 82.6,71 L74.4,71 A1.4,1.4 0 0 1 73,69.6 L73,66.4 A1.4,1.4 0 0 1 74.4,65 Z\" fill=\"#A88B69\"/><path d=\"M20.4,72 L28.6,72 A1.4,1.4 0 0 1 30,73.4 L30,76.6 A1.4,1.4 0 0 1 28.6,78 L20.4,78 A1.4,1.4 0 0 1 19,76.6 L19,73.4 A1.4,1.4 0 0 1 20.4,72 Z\" fill=\"#7E6448\"/><path d=\"M32.4,72 L40.6,72 A1.4,1.4 0 0 1 42,73.4 L42,76.6 A1.4,1.4 0 0 1 40.6,78 L32.4,78 A1.4,1.4 0 0 1 31,76.6 L31,73.4 A1.4,1.4 0 0 1 32.4,72 Z\" fill=\"#937A5C\"/><path d=\"M68.4,72 L76.6,72 A1.4,1.4 0 0 1 78,73.4 L78,76.6 A1.4,1.4 0 0 1 76.6,78 L68.4,78 A1.4,1.4 0 0 1 67,76.6 L67,73.4 A1.4,1.4 0 0 1 68.4,72 Z\" fill=\"#9A7E60\"/><path d=\"M80.4,72 L88.6,72 A1.4,1.4 0 0 1 90,73.4 L90,76.6 A1.4,1.4 0 0 1 88.6,78 L80.4,78 A1.4,1.4 0 0 1 79,76.6 L79,73.4 A1.4,1.4 0 0 1 80.4,72 Z\" fill=\"#8A6E52\"/><path d=\"M28,22 L80,22 L80,44 L28,44 Z\" fill=\"#120A06\" fill-opacity=\"0.30\"/><path class=\"hf-L\" d=\"M28,62 L80,62 L80,82 L28,82 Z\" fill=\"#FFB861\" fill-opacity=\"0.14\"/><path d=\"M30,56 A24,19 0 1 0 78,56 A24,19 0 1 0 30,56 Z\" fill=\"#120A06\" fill-opacity=\"0.22\"/><path d=\"M37,52 A17,14 0 1 0 71,52 A17,14 0 1 0 37,52 Z\" fill=\"#120A06\" fill-opacity=\"0.20\"/></g><path d=\"M40,80 L40,58 Q40,50 54,50 Q68,50 68,58 L68,80 Z\" fill=\"#190C07\"/><path class=\"hf-L\" d=\"M40,72 A14,10 0 1 0 68,72 A14,10 0 1 0 40,72 Z\" fill=\"#7A2F10\" fill-opacity=\"0.60\"/><path class=\"hf-L\" d=\"M40,80 L40,58 Q40,50 54,50 Q68,50 68,58 L68,80 L66,80 L66,58.4 Q66,52 54,52 Q42,52 42,58.4 L42,80 Z\" fill=\"#D6A96F\" fill-opacity=\"0.50\"/><path d=\"M30,78 L78,78 L73,85 L35,85 Z\" fill=\"#7E6448\"/><path d=\"M30,78 L78,78 L76.6,80 L31.4,80 Z\" fill=\"#AD8E6A\"/><path class=\"hf-L\" d=\"M32,82 A22,4.2 0 1 0 76,82 A22,4.2 0 1 0 32,82 Z\" fill=\"#FFB861\" fill-opacity=\"0.26\"/><path class=\"hf-L\" d=\"M39,70 A16,14 0 1 0 71,70 A16,14 0 1 0 39,70 Z\" fill=\"#FFA23A\" fill-opacity=\"0.22\"/><path class=\"hf-L\" d=\"M44,71 A11,9 0 1 0 66,71 A11,9 0 1 0 44,71 Z\" fill=\"#FFA23A\" fill-opacity=\"0.26\"/><path class=\"hf-L\" d=\"M45.2,75.2 L62.8,75.2 A2.2,2.2 0 0 1 65,77.4 L65,77.4 A2.2,2.2 0 0 1 62.8,79.6 L45.2,79.6 A2.2,2.2 0 0 1 43,77.4 L43,77.4 A2.2,2.2 0 0 1 45.2,75.2 Z\" fill=\"#FF7A2E\"/><path class=\"hf-L\" d=\"M45.1,77.4 A0.9,0.9 0 1 0 46.9,77.4 A0.9,0.9 0 1 0 45.1,77.4 Z\" fill=\"#FFC46A\"/><path class=\"hf-L\" d=\"M50.3,78.2 A0.7,0.7 0 1 0 51.7,78.2 A0.7,0.7 0 1 0 50.3,78.2 Z\" fill=\"#FFC46A\"/><path class=\"hf-L\" d=\"M56.2,77.2 A0.8,0.8 0 1 0 57.8,77.2 A0.8,0.8 0 1 0 56.2,77.2 Z\" fill=\"#FFC46A\"/><path class=\"hf-L\" d=\"M61.3,78 A0.7,0.7 0 1 0 62.7,78 A0.7,0.7 0 1 0 61.3,78 Z\" fill=\"#FFC46A\"/><g transform=\"rotate(-8 54 73.7)\"><path d=\"M43.2,71 L64.8,71 A2.7,2.7 0 0 1 67.5,73.7 L67.5,73.7 A2.7,2.7 0 0 1 64.8,76.4 L43.2,76.4 A2.7,2.7 0 0 1 40.5,73.7 L40.5,73.7 A2.7,2.7 0 0 1 43.2,71 Z\" fill=\"#5B3B26\"/><path d=\"M39.4,74.4 A1.8,2.7 0 1 0 43,74.4 A1.8,2.7 0 1 0 39.4,74.4 Z\" fill=\"#8A6442\"/></g><g transform=\"rotate(7 54 76)\"><path d=\"M44.1,73.4 L64.9,73.4 A2.6,2.6 0 0 1 67.5,76 L67.5,76 A2.6,2.6 0 0 1 64.9,78.6 L44.1,78.6 A2.6,2.6 0 0 1 41.5,76 L41.5,76 A2.6,2.6 0 0 1 44.1,73.4 Z\" fill=\"#47301F\"/><path d=\"M64.7,76 A1.7,2.6 0 1 0 68.1,76 A1.7,2.6 0 1 0 64.7,76 Z\" fill=\"#79573A\"/></g><path class=\"hf-L\" d=\"M46,74.6 C50,74.2 54,74.6 58,74.2\" fill=\"none\" stroke=\"#FF7A2E\" stroke-width=\"0.8\" stroke-linecap=\"round\" stroke-linejoin=\"miter\"/><path class=\"hf-L\" d=\"M55,55.5 C52,61.5 46.8,64.6 46.8,70.8 C46.8,76.4 50.4,79.6 55,79.6 C59.6,79.6 63.2,76.4 63.2,70.8 C63.2,66.8 61.2,63.8 58.8,60.8 C58.4,63.8 57,65.4 55.6,65.4 C57.2,61.8 56.8,58.2 55,55.5 Z\" fill=\"#C9471A\"/><path class=\"hf-L\" d=\"M47.1,66.4 C45.7,69 44.7,70.6 44.7,72.6 C44.7,75.6 46.3,77.6 48.3,77.6 C49.9,77.6 50.9,76.4 50.9,74.4 C50.9,71.6 48.9,69.8 47.1,66.4 Z\" fill=\"#F0862B\"/><path class=\"hf-L\" d=\"M62.1,64.4 C60.7,67.4 59.5,69.2 59.5,71.6 C59.5,74.8 61.1,76.8 62.9,76.8 C64.5,76.8 65.5,75.4 65.5,73.4 C65.5,70.4 63.9,68.2 62.1,64.4 Z\" fill=\"#F0862B\"/><path class=\"hf-L\" d=\"M55,58.8 C52.6,63.6 48.8,66.2 48.8,71.2 C48.8,76 51.6,78.8 55,78.8 C58.4,78.8 61.2,76 61.2,71.2 C61.2,67.8 59.6,65.2 57.6,62.6 C57.3,65.2 56.2,66.6 55,66.6 C56.4,63.6 56,61 55,58.8 Z\" fill=\"#FFC14C\"/><path class=\"hf-L\" d=\"M55,64.2 C53.2,67.4 51.9,69.4 51.9,71.8 C51.9,74.8 53.3,76.6 55,76.6 C56.7,76.6 58.1,74.8 58.1,71.8 C58.1,69.4 56.8,67.4 55,64.2 Z\" fill=\"#FFF0BE\"/><path class=\"hf-L\" d=\"M55,69.4 C54.1,71.2 53.5,72.2 53.5,73.4 C53.5,74.9 54.2,75.8 55,75.8 C55.8,75.8 56.5,74.9 56.5,73.4 C56.5,72.2 55.9,71.2 55,69.4 Z\" fill=\"#FFFBEE\"/><path class=\"hf-L\" d=\"M47.3,58.6 A0.9,0.9 0 1 0 49.1,58.6 A0.9,0.9 0 1 0 47.3,58.6 Z\" fill=\"#FFCB7A\" fill-opacity=\"0.85\"/><path class=\"hf-L\" d=\"M60.65,56.4 A0.75,0.75 0 1 0 62.15,56.4 A0.75,0.75 0 1 0 60.65,56.4 Z\" fill=\"#FFCB7A\" fill-opacity=\"0.70\"/><path class=\"hf-L\" d=\"M57,52.6 A0.6,0.6 0 1 0 58.2,52.6 A0.6,0.6 0 1 0 57,52.6 Z\" fill=\"#FFCB7A\" fill-opacity=\"0.50\"/><path d=\"M41.6,78 L41.6,55.4 L50,55.4\" fill=\"none\" stroke=\"#241D18\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"miter\"/><path d=\"M50,55.4 L50,58.2\" fill=\"none\" stroke=\"#241D18\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-linejoin=\"miter\"/><path d=\"M44.4,59.6 A6,5.2 0 0 1 55.6,59.6\" fill=\"none\" stroke=\"#241D18\" stroke-width=\"1.1\" stroke-linecap=\"butt\" stroke-linejoin=\"miter\"/><path d=\"M44.4,58.8 L55.6,58.8 A1.1,1.1 0 0 1 56.7,59.9 L56.7,59.9 A1.1,1.1 0 0 1 55.6,61 L44.4,61 A1.1,1.1 0 0 1 43.3,59.9 L43.3,59.9 A1.1,1.1 0 0 1 44.4,58.8 Z\" fill=\"#3A332D\"/><path d=\"M44,61 L56,61 A6,6.6 0 0 1 44,61 Z\" fill=\"#2A2420\"/><path d=\"M46.2,64.6 A4.4,4.2 0 0 0 48.8,67.4\" fill=\"none\" stroke=\"#6E6159\" stroke-width=\"1\" stroke-linecap=\"round\" stroke-linejoin=\"miter\"/><path d=\"M24,36 L84,36 L84,43.6 L81.6,46 L26.4,46 L24,43.6 Z\" fill=\"#5A3A24\"/><path d=\"M24,36 L84,36 L84,38.2 L24,38.2 Z\" fill=\"#8A5F3C\"/><path d=\"M28,41 L46,41\" fill=\"none\" stroke=\"#3A2214\" stroke-width=\"0.6\" stroke-linecap=\"round\" stroke-linejoin=\"miter\"/><path d=\"M50,43.2 L72,43.2\" fill=\"none\" stroke=\"#3A2214\" stroke-width=\"0.6\" stroke-linecap=\"round\" stroke-linejoin=\"miter\"/><path d=\"M58,40.2 L80,40.2\" fill=\"none\" stroke=\"#3A2214\" stroke-width=\"0.6\" stroke-linecap=\"round\" stroke-linejoin=\"miter\"/><path d=\"M33.2,36 L35,36 A0.6,0.6 0 0 1 35.6,36.6 L35.6,45.4 A0.6,0.6 0 0 1 35,46 L33.2,46 A0.6,0.6 0 0 1 32.6,45.4 L32.6,36.6 A0.6,0.6 0 0 1 33.2,36 Z\" fill=\"#241D18\"/><path d=\"M73,36 L74.8,36 A0.6,0.6 0 0 1 75.4,36.6 L75.4,45.4 A0.6,0.6 0 0 1 74.8,46 L73,46 A0.6,0.6 0 0 1 72.4,45.4 L72.4,36.6 A0.6,0.6 0 0 1 73,36 Z\" fill=\"#241D18\"/><path d=\"M33.3,38.6 A0.8,0.8 0 1 0 34.9,38.6 A0.8,0.8 0 1 0 33.3,38.6 Z\" fill=\"#5E544B\"/><path d=\"M33.3,43.4 A0.8,0.8 0 1 0 34.9,43.4 A0.8,0.8 0 1 0 33.3,43.4 Z\" fill=\"#5E544B\"/><path d=\"M73.1,38.6 A0.8,0.8 0 1 0 74.7,38.6 A0.8,0.8 0 1 0 73.1,38.6 Z\" fill=\"#5E544B\"/><path d=\"M73.1,43.4 A0.8,0.8 0 1 0 74.7,43.4 A0.8,0.8 0 1 0 73.1,43.4 Z\" fill=\"#5E544B\"/><path d=\"M29.8,35.2 A4.2,1.5 0 1 0 38.2,35.2 A4.2,1.5 0 1 0 29.8,35.2 Z\" fill=\"#6E6159\"/><path d=\"M31.8,35.2 A2.2,1.8 0 0 1 36.2,35.2 Z\" fill=\"#5E544B\"/><path d=\"M33.7,27.6 L34.3,27.6 A1,1 0 0 1 35.3,28.6 L35.3,34.6 A1,1 0 0 1 34.3,35.6 L33.7,35.6 A1,1 0 0 1 32.7,34.6 L32.7,28.6 A1,1 0 0 1 33.7,27.6 Z\" fill=\"#F0E2C2\"/><path d=\"M32.7,31 C33.5,32.4 32.9,33.6 32.7,34.6 L31.6,34.6 C31.6,33.2 31.9,32 32.7,31 Z\" fill=\"#D8C8A4\"/><path class=\"hf-L\" d=\"M34,23.6 C35.5,25.6 35.9,26.4 35.9,27.4 C35.9,28.8 35.1,29.7 34,29.7 C32.9,29.7 32.1,28.8 32.1,27.4 C32.1,26.4 32.5,25.6 34,23.6 Z\" fill=\"#FFD276\"/><path class=\"hf-L\" d=\"M34,26.4 C34.7,27.4 34.9,27.9 34.9,28.4 C34.9,29.1 34.5,29.5 34,29.5 C33.5,29.5 33.1,29.1 33.1,28.4 C33.1,27.9 33.3,27.4 34,26.4 Z\" fill=\"#FFF6DC\"/><path d=\"M78.4,30.2 A2.5,2.5 0 0 1 78.4,34.6\" fill=\"none\" stroke=\"#8C8475\" stroke-width=\"1.7\" stroke-linecap=\"butt\" stroke-linejoin=\"miter\"/><path d=\"M71.1,28.2 L77.3,28.2 A1.3,1.3 0 0 1 78.6,29.5 L78.6,34.7 A1.3,1.3 0 0 1 77.3,36 L71.1,36 A1.3,1.3 0 0 1 69.8,34.7 L69.8,29.5 A1.3,1.3 0 0 1 71.1,28.2 Z\" fill=\"#8C8475\"/><path d=\"M69.8,30.4 L78.6,30.4 L78.6,31.5 L69.8,31.5 Z\" fill=\"#B9B2A2\" fill-opacity=\"0.70\"/><path d=\"M69.8,33.6 L78.6,33.6 L78.6,34.7 L69.8,34.7 Z\" fill=\"#B9B2A2\" fill-opacity=\"0.55\"/><path d=\"M69.6,28.2 A4.6,1.8 0 1 0 78.8,28.2 A4.6,1.8 0 1 0 69.6,28.2 Z\" fill=\"#EFE7D4\"/>";

  // The design is a 390-wide phone; the stage is the part of it that is laid out, the medallion and the words.
  const STAGE_W = 390, STAGE_H = 520;
  const RING_R = 91;                          // the medallion's ring, in the orbit's own units (its centre 150,150)
  const FIRE = [150, 188];                    // where the fire is in the icon, in the same units

  const CORNER = '<g fill="none" stroke="#c8994f" stroke-width="1.3" stroke-linecap="round"><path d="M8 56V24C8 14 14 8 24 8h32"/><path d="M16 40c0-10 4-16 12-18 6-2 10 2 9 7-1 4-6 5-8 2"/><circle cx="8" cy="8" r="2.4"/></g>';
  const RULE = '<g fill="none" stroke="#c8994f" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10H82" stroke-width="1.4"/><path d="M12 5H78M12 15H78" stroke-width=".8" opacity=".55"/><path d="M90 10l7-7M90 10l7 7" stroke-width="1.2"/><path d="M114 10l6-6 6 6-6 6z" stroke-width="1.3"/><path d="M150 10l-7-7M150 10l-7 7" stroke-width="1.2"/><path d="M158 10H236" stroke-width="1.4"/><path d="M162 5H228M162 15H228" stroke-width=".8" opacity=".55"/></g>';

  const CSS = `
.hf { position: fixed; inset: 0; z-index: 2147483000; background: #0b0705; overflow: hidden; pointer-events: auto; }
.hf.parting { background: transparent; pointer-events: none; }
.hf > * { position: absolute; }
/* The app sizes and outlines every svg for its line icons (style.css); none of that belongs to these drawings. */
.hf svg { fill: none; stroke: none; stroke-width: 1; stroke-linecap: butt; stroke-linejoin: miter; }
.hf svg.hf-rule { width: 240px; height: 20px; }
.hf-wall { inset: 0; width: 100%; height: 100%; display: block; }
.hf-veil { inset: 0; background: radial-gradient(ellipse 80% 55% at 50% 38%, rgba(70,34,14,.18) 0%, rgba(16,11,8,.5) 55%, rgba(8,6,5,.88) 100%); }
.hf-f1 { inset: 22px; border: 1px solid rgba(200,153,79,.45); border-radius: 18px; }
.hf-f2 { inset: 30px; border: 1px solid rgba(200,153,79,.18); border-radius: 13px; }
.hf-c { width: 64px; height: 64px; display: block; }
.hf-stage { left: 50%; top: 0; width: ${STAGE_W}px; height: ${STAGE_H}px; transform-origin: 50% 0; }
.hf-stage > * { position: absolute; }
.hf-disc { left: 105px; top: 60px; width: 180px; height: 180px; border-radius: 50%; background: radial-gradient(circle at 50% 62%, #241309 0%, #110b08 70%); }
.hf-iglow { left: 115px; top: 80px; width: 160px; height: 160px; border-radius: 50%; background: radial-gradient(circle at 50% 60%, rgba(231,154,58,.5) 0%, rgba(180,92,28,.16) 45%, rgba(0,0,0,0) 70%); opacity: 0; }
.hf-icon { left: 130px; top: 76px; width: 130px; height: 144px; display: block; filter: brightness(.9); }
.hf-icon .hf-L { opacity: var(--lit, 0); }
.hf-orbit { left: 45px; top: 0; width: 300px; height: 300px; display: block; overflow: visible; }
.hf-words { left: 0; right: 0; top: 330px; display: flex; flex-direction: column; align-items: center; gap: 16px; transition: opacity .3s; }
.hf-words h1 { margin: 0; font: 600 40px/1.2 Cinzel, Georgia, serif; letter-spacing: .26em; padding-left: .26em; color: #d6a85c; }
.hf-words p { margin: 0; font: italic 18px/1.3 "EB Garamond", Georgia, serif; color: #b39a72; }
.hf-words svg { display: block; }
.hf-dots { display: flex; gap: 12px; }
.hf-dots i { width: 7px; height: 7px; background: #c8994f; transform: rotate(45deg); animation: hf-dot 1.5s ease-in-out infinite; }
.hf-dots i:nth-child(2) { animation-delay: .25s; } .hf-dots i:nth-child(3) { animation-delay: .5s; }
@keyframes hf-dot { 0%, 100% { opacity: .25; } 50% { opacity: 1; } }
.hf-iris { border-radius: 50%; border: 2px solid #f0c777; box-shadow: 0 0 18px 4px rgba(255,190,90,.55), inset 0 0 18px 4px rgba(255,190,90,.35); opacity: 0; pointer-events: none; }
`;

  /** A repeatable random: the same wall every time it is drawn at a size. */
  function seeded(n) {
    let x = n >>> 0 || 1;
    return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 100000) / 100000; };
  }

  /*
   * The wall: fieldstone, laid wider than tall, of mixed sizes, each its own cell of the space between its
   * neighbours, shrunk back from them for the mortar and worn round at the corners. Very dark, a few shades apart,
   * with a faint lighter top and a shadowed foot, so it reads as stone and stays behind everything.
   */
  const SX = 1.45;
  function clipPoly(poly, nx, ny, c) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const da = nx * a[0] + ny * a[1] - c, db = nx * b[0] + ny * b[1] - c;
      if (da <= 0) out.push(a);
      if ((da < 0) !== (db < 0) && da !== db) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    return out;
  }
  function cellsOf(pts, W, H, gaps) {
    const res = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      let poly = [[-60, -60], [W / SX + 60, -60], [W / SX + 60, H + 60], [-60, H + 60]];
      for (let j = 0; j < pts.length && poly.length; j++) {
        if (i === j) continue;
        const q = pts[j];
        if (Math.abs(q[0] - p[0]) > 120 || Math.abs(q[1] - p[1]) > 160) continue;
        let nx = q[0] - p[0], ny = q[1] - p[1]; const L = Math.hypot(nx, ny) || 1; nx /= L; ny /= L;
        poly = clipPoly(poly, nx, ny, nx * (p[0] + q[0]) / 2 + ny * (p[1] + q[1]) / 2 - gaps[i]);
      }
      res.push(poly);
    }
    return res;
  }
  function paintWall(s) {
    const { w, h, dpr } = s, g = s.wctx;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = "#110b08";
    g.fillRect(0, 0, w, h);
    const R = seeded(11);
    const n = Math.round(clamp(150 * (w * h) / (390 * 844), 60, 1400));
    let pts = Array.from({ length: n }, () => [R() * (w / SX + 40) - 20, R() * (h + 60) - 30]);
    // One step towards even: packed enough to be a wall, uneven enough to have been laid by hand.
    pts = cellsOf(pts, w, h, new Array(n).fill(0)).map((c, i) => c.length ? [c.reduce((a, p) => a + p[0], 0) / c.length, c.reduce((a, p) => a + p[1], 0) / c.length] : pts[i]);
    const gaps = pts.map(() => 1.4 + R() * 1.2);
    for (const cell of cellsOf(pts, w, h, gaps)) {
      if (cell.length < 3) continue;
      const c = cell.map(([x, y]) => [x * SX, y]);
      const path = new Path2D();
      let top = Infinity, bot = -Infinity;
      for (let i = 0; i < c.length; i++) {
        const a = c[(i - 1 + c.length) % c.length], b = c[i], d = c[(i + 1) % c.length];
        const r1 = 0.22 + R() * 0.2, r2 = 0.22 + R() * 0.2;
        const s0 = [b[0] + (a[0] - b[0]) * r1, b[1] + (a[1] - b[1]) * r1], s1 = [b[0] + (d[0] - b[0]) * r2, b[1] + (d[1] - b[1]) * r2];
        if (i === 0) path.moveTo(s0[0], s0[1]); else path.lineTo(s0[0], s0[1]);
        path.quadraticCurveTo(b[0], b[1], s1[0], s1[1]);
        top = Math.min(top, b[1]); bot = Math.max(bot, b[1]);
      }
      path.closePath();
      const v = R() * 2 - 1, u = R() * 2 - 1;
      g.fillStyle = `rgb(${Math.round(31 + v * 3.5 + u * 1.2)},${Math.round(23 + v * 2.6)},${Math.round(18 + v * 1.8 - u * 0.9)})`;
      g.fill(path);
      const lip = g.createLinearGradient(0, top, 0, bot);
      lip.addColorStop(0, "rgba(255,255,255,.035)"); lip.addColorStop(0.3, "rgba(255,255,255,0)");
      lip.addColorStop(0.7, "rgba(0,0,0,0)"); lip.addColorStop(1, "rgba(0,0,0,.14)");
      g.fillStyle = lip;
      g.fill(path);
    }
  }

  /** A point on a circle about the orbit's centre, degrees clockwise from the top. */
  const onRing = (r, deg) => { const t = deg * Math.PI / 180; return [150 + r * Math.sin(t), 150 - r * Math.cos(t)]; };
  const arc = (r, d0, d1) => { const a = onRing(r, d0), b = onRing(r, d1); return `M${a[0].toFixed(2)} ${a[1].toFixed(2)}A${r} ${r} 0 ${Math.abs(d1 - d0) > 180 ? 1 : 0} 1 ${b[0].toFixed(2)} ${b[1].toFixed(2)}`; };

  function orbitSvg() {
    // The gold left on the ring behind the wisp: brightest at the wisp, gone by the time it comes round again.
    let trail = "";
    for (let i = 0; i < 27; i++) trail += `<path d="${arc(RING_R, -(i + 1) * 12 - 0.5, -i * 12)}" fill="none" stroke="#e8b86a" stroke-width="${(2.4 - i * 0.05).toFixed(2)}" opacity="${Math.max(0, 0.95 - i * 0.036).toFixed(2)}"/>`;
    const [bx, by] = onRing(RING_R, 0), t0 = onRing(RING_R, -60), t1 = onRing(RING_R, -24);
    return `<svg class="hf-orbit" viewBox="0 0 300 300" aria-hidden="true">
<defs>
<linearGradient id="hf-tail" gradientUnits="userSpaceOnUse" x1="${t0[0]}" y1="${t0[1]}" x2="${bx}" y2="${by}"><stop offset="0" stop-color="#d6a85c" stop-opacity="0"/><stop offset=".7" stop-color="#e8b86a" stop-opacity=".35"/><stop offset="1" stop-color="#ffe2a0" stop-opacity=".7"/></linearGradient>
<linearGradient id="hf-ctail" gradientUnits="userSpaceOnUse" x1="${t1[0]}" y1="${t1[1]}" x2="${bx}" y2="${by}"><stop offset="0" stop-color="#fff6dc" stop-opacity="0"/><stop offset="1" stop-color="#fff6dc" stop-opacity=".9"/></linearGradient>
<radialGradient id="hf-halo"><stop offset="0" stop-color="#fff4d2" stop-opacity=".7"/><stop offset=".35" stop-color="#ffc870" stop-opacity=".3"/><stop offset="1" stop-color="#ff9a3a" stop-opacity="0"/></radialGradient>
<radialGradient id="hf-core" cx="45%" cy="40%"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#fff0c0"/><stop offset="1" stop-color="#f0b452"/></radialGradient>
</defs>
<circle cx="150" cy="150" r="${RING_R}" fill="none" stroke="#c8994f" stroke-opacity=".16"/>
<circle cx="150" cy="150" r="84" fill="none" stroke="#c8994f" stroke-opacity=".3"/>
<circle class="hf-full" cx="150" cy="150" r="${RING_R}" fill="none" stroke="#e8b86a" stroke-width="2.4" opacity="0"/>
<g class="hf-trail">${trail}
<path d="${arc(RING_R, -60, 0)}" fill="none" stroke="url(#hf-tail)" stroke-width="7" stroke-linecap="round"/>
<path d="${arc(RING_R, -24, 0)}" fill="none" stroke="url(#hf-ctail)" stroke-width="2.1" stroke-linecap="round"/>
</g>
<g class="hf-wisp"><circle class="hf-halo" r="26" fill="url(#hf-halo)"/><circle class="hf-core" r="7" fill="url(#hf-core)"/></g>
</svg>`;
  }

  function loadFonts() {
    if (!window.FontFace || !document.fonts) return Promise.resolve();
    // The phone's boot page is a file in the APK with no server behind it; the fonts are in the app's bundle there.
    const base = location.protocol === "file:" ? "nodejs-project/public/fonts/" : "/fonts/";
    const faces = [
      new FontFace("Cinzel", `url(${base}Cinzel-600-normal.woff2)`, { weight: "600" }),
      new FontFace("EB Garamond", `url(${base}EBGaramond-400-italic.woff2)`, { style: "italic" }),
    ];
    return Promise.all(faces.map((f) => f.load().then((ff) => document.fonts.add(ff)).catch(() => {})));
  }

  let state = null;

  function layout(s) {
    s.w = window.innerWidth; s.h = window.innerHeight;
    s.dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2));
    s.wall.width = Math.round(s.w * s.dpr); s.wall.height = Math.round(s.h * s.dpr);
    paintWall(s);
    s.k = clamp(Math.min(s.w / STAGE_W, s.h / 700) * 0.98, 0.7, 1.45);
    s.top = Math.max(36, (s.h - STAGE_H * s.k) / 2 - s.h * 0.01);
    s.stage.style.transform = `translateX(-50%) translate(0, ${s.top}px) scale(${s.k})`;
    // The ring's centre on the screen, for the opening.
    s.cx = s.w / 2; s.cy = s.top + 150 * s.k;
  }

  function place(s, now) {
    const e = s.partAt ? now - s.partAt : -1;
    const deg = ((Date.now() % LAP_MS) / LAP_MS) * 360 + (e > 0 ? 160 * easeIn(clamp((e - DIVE_AT) / DIVE_MS, 0, 1)) : 0);
    s.trail.setAttribute("transform", `rotate(${deg.toFixed(2)} 150 150)`);
    let x, y, core = 7, halo = 26;
    if (e < 0) {
      [x, y] = onRing(RING_R, deg);
    } else {
      const c = clamp(e / CLOSE_MS, 0, 1);
      s.full.setAttribute("opacity", easeOut(c).toFixed(3));
      const d = clamp((e - DIVE_AT) / DIVE_MS, 0, 1);
      const ring = onRing(RING_R * (1 - 0.45 * d), deg);
      x = lerp(ring[0], FIRE[0], easeInOut(d)); y = lerp(ring[1], FIRE[1], easeInOut(d));
      s.trail.setAttribute("opacity", (1 - d).toFixed(3));
      core = 7 * (1 - 0.6 * d);
      const l = clamp((e - LIGHT_AT) / LIGHT_MS, 0, 1);
      // As it lands: a flash where it went in, then it is the fire.
      halo = 26 + 50 * easeOut(l);
      s.wisp.setAttribute("opacity", (d < 1 ? 1 : 1 - easeOut(l)).toFixed(3));
      s.core.setAttribute("opacity", (1 - l).toFixed(3));
      s.icon.style.setProperty("--lit", easeOut(l).toFixed(3));
      s.icon.style.filter = `brightness(${(0.9 + 0.1 * easeOut(l)).toFixed(3)})`;
      s.iglow.style.opacity = (easeOut(l) * (0.92 + 0.08 * Math.sin(now / 90))).toFixed(3);
      const o = clamp((e - OPEN_AT) / OPEN_MS, 0, 1);
      if (o > 0) {
        if (!s.root.classList.contains("parting")) s.root.classList.add("parting");
        const far = Math.hypot(Math.max(s.cx, s.w - s.cx), Math.max(s.cy, s.h - s.cy)) + 40;
        // First the inside of the ring gives way to the app, softly; then the ring opens with the app inside it.
        const inner = 1 - easeInOut(clamp(o / 0.24, 0, 1));
        const r0 = RING_R * s.k, rr = r0 + (far - r0) * easeIn(clamp((o - 0.14) / 0.86, 0, 1));
        const m = `radial-gradient(circle at ${s.cx}px ${s.cy}px, rgba(0,0,0,${inner.toFixed(3)}) ${rr.toFixed(1)}px, #000 ${(rr + 1.5).toFixed(1)}px)`;
        s.root.style.webkitMaskImage = m; s.root.style.maskImage = m;
        s.iris.style.cssText = `left:${s.cx - rr}px;top:${s.cy - rr}px;width:${rr * 2}px;height:${rr * 2}px;opacity:${(1 - easeIn(o) * 0.7).toFixed(3)}`;
        s.full.setAttribute("opacity", "0");
        s.words.style.opacity = String(1 - o);
        if (o >= 1) return true;
      }
    }
    s.wisp.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
    s.halo.setAttribute("r", halo.toFixed(2));
    s.core.setAttribute("r", core.toFixed(2));
    return false;
  }

  function frame(now) {
    const s = state;
    if (!s) return;
    if (place(s, now)) return finish(s);
    s.raf = requestAnimationFrame(frame);
  }

  function finish(s) {
    cancelAnimationFrame(s.raf);
    window.removeEventListener("resize", s.onResize);
    state = null;
    if (s.done) s.done();
  }

  function light(root, opts = {}) {
    if (!root || state) return;
    if (!document.getElementById("hf-style")) {
      const st = document.createElement("style");
      st.id = "hf-style";
      st.textContent = CSS;
      document.head.appendChild(st);
    }
    const still = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
    root.classList.add("hf");
    const corner = (pos, flip) => `<svg class="hf-c" viewBox="0 0 64 64" aria-hidden="true" style="${pos};transform:${flip}">${CORNER}</svg>`;
    root.innerHTML = `<canvas class="hf-wall"></canvas><div class="hf-veil"></div><div class="hf-f1"></div><div class="hf-f2"></div>
${corner("left:14px;top:14px", "none")}${corner("right:14px;top:14px", "scaleX(-1)")}${corner("left:14px;bottom:14px", "scaleY(-1)")}${corner("right:14px;bottom:14px", "scale(-1,-1)")}
<div class="hf-stage"><div class="hf-disc"></div><div class="hf-iglow"></div>
<svg class="hf-icon" viewBox="18 10 72 80" aria-hidden="true">${ICON}</svg>
${orbitSvg()}
<div class="hf-words" style="opacity:0"><h1>HEARTH</h1><svg class="hf-rule" width="240" height="20" viewBox="0 0 240 20" aria-hidden="true">${RULE}</svg><p>The fire is being lit</p><div class="hf-dots"><i></i><i></i><i></i></div></div></div>
<div class="hf-iris"></div>`;
    const q = (c) => root.querySelector(c);
    const s = {
      root, still, lit: !!opts.lit, raf: 0, done: null, partAt: 0,
      wall: q(".hf-wall"), stage: q(".hf-stage"), trail: q(".hf-trail"), full: q(".hf-full"), wisp: q(".hf-wisp"),
      halo: q(".hf-halo"), core: q(".hf-core"), icon: q(".hf-icon"), iglow: q(".hf-iglow"), words: q(".hf-words"), iris: q(".hf-iris"),
    };
    s.wctx = s.wall.getContext("2d");
    state = s;
    // The words wait for their own type rather than flashing up in Georgia first; not for long.
    let shown = false;
    const show = () => { if (!shown) { shown = true; s.words.style.opacity = "1"; } };
    loadFonts().then(show); setTimeout(show, 700);
    let pending = 0;
    s.onResize = () => { clearTimeout(pending); pending = setTimeout(() => { if (state === s) layout(s); }, 120); };
    layout(s);
    window.addEventListener("resize", s.onResize);
    if (still) {
      // Nothing moving: the hearth as it will be once lit, the ring whole.
      s.icon.style.setProperty("--lit", "1"); s.icon.style.filter = "none"; s.iglow.style.opacity = "1";
      s.trail.setAttribute("opacity", "0"); s.wisp.setAttribute("opacity", "0"); s.full.setAttribute("opacity", "1");
      return;
    }
    place(s, performance.now());
    s.raf = requestAnimationFrame(frame);
  }

  /** The lap closes, the wisp drops into the hearth, it lights, and the ring opens. Resolves once it is gone. */
  function part() {
    const s = state;
    if (!s) return Promise.resolve();
    if (s.still) {
      s.root.style.transition = "opacity .35s linear";
      s.root.style.opacity = "0";
      return new Promise((r) => setTimeout(() => { finish(s); r(); }, 380));
    }
    if (s.partAt) return new Promise((r) => { const prev = s.done; s.done = () => { prev && prev(); r(); }; });
    s.partAt = performance.now();
    return new Promise((r) => { s.done = r; });
  }

  window.HearthFire = { light, part, RISE_MS };
})();
