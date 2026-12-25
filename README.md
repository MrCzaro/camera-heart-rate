# Camera heart rate

A web page that reads your heart rate from your camera in 30 seconds and your breathing in 60. Everything happens
inside your browser: your video stays on your device and is never saved. In English and Polish.

**Where it stands: step 1 of 8.** The page turns the camera on and off and shows the minute a reading takes. It measures
nothing yet.

It comes from the [CRVSE project](https://github.com/MrCzaro/QualityPhys---CRVSE-Project), which trained the neural
network and measured how well it does. It is a research demo, not a medical device.

## Try it

You need [Node](https://nodejs.org) 24.2 or newer, and Chrome or Edge.

    npm start

Then open the address it prints. Only your own computer can reach it.

## Test it

    npm install
    npm test

The page itself needs no packages. `npm install` fetches only Playwright, which drives the browser in the tests. If the
tests say the browser is missing, run `npx playwright install chromium` once. They use the browser's built-in test
picture, never your camera.

## What is inside

| File | What it does |
|---|---|
| `index.html` | every word and part of the page, in both languages |
| `style.css` | how it looks |
| `src/camera.js` | turns the camera on and off, and says why when it can't |
| `src/reading.js` | one reading, from Start until the camera is off |
| `src/lines.js` | draws the line from the face to the number |
| `src/language.js` | switches between English and Polish |
| `src/page.js` | brings these together |
| `tools/serve.js` | shows the page on your own computer |
| `tests/` | what the page promises, checked in a real browser |

## Licence

[Apache 2.0](LICENSE)
