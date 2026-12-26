# Camera heart rate

A web page that reads your heart rate from your camera in 30 seconds and your breathing in 60. Everything happens
inside your browser: your video stays on your device and is never saved. In English and Polish.

**Where it stands: step 2 of 8.** The page reads the heart rate with a neural network. It does not yet check whether
your light, your movement or your camera allow a good reading. A second method, POS, and breathing come later.

It comes from the [CRVSE project](https://github.com/MrCzaro/QualityPhys---CRVSE-Project), which trained the neural
network and measured how well it does. It is a research demo, not a medical device.

## Try it

You need [Node](https://nodejs.org) 24.2 or newer, and Chrome or Edge on a computer. Phones come in step 7.

    npm start

Then open the address it prints. Only your own computer can reach it.

## How it reads your heart rate

1. The camera takes 30 pictures a second. The page finds your face and puts a red frame around it, which then stays put.
2. It cuts every picture to that frame and makes it 72 pixels wide and high.
3. The neural network looks at about 5 seconds of these small pictures at a time and draws the pulse wave it sees in
   your skin's colour.
4. The strongest rhythm in a wave is one reading. In 30 seconds the page takes up to ten and shows the middle one. If
   fewer than half of them are clear, it calls the number rough; with too few, it shows none.

The arithmetic is that of the project's own app in Python, and the tests compare the two. One thing is new: when a busy
computer hands over pictures late, or loses some, the page allows for the time each one was really taken.

## Nothing leaves your device

A rule in `index.html` (its content security policy) has the browser refuse to send or load anything beyond this
page's own files. The tests try to get past it. The small pictures are kept in memory only while a reading lasts.

One of the libraries, MediaPipe, would tell Google once a minute how much it is used, though never send a picture. The
page stops that too.

## Test it

    npm install
    npm test

The page itself needs no packages. `npm install` fetches only Playwright, which drives the browser in the tests. If the
tests say the browser is missing, run `npx playwright install chromium` once. They never use your camera: the browser
plays them a film of a drawn face with a known pulse. Some take a reading as long as a real one, so give them a minute.

## What is inside

| File | What it does |
|---|---|
| `index.html` | every word and part of the page, in both languages |
| `style.css` | how it looks |
| `src/page.js` | brings the parts below together |
| `src/camera.js` | turns the camera on and off, and says why when it can't |
| `src/reading.js` | one reading, from Start until the camera is off |
| `src/pulse.js` | starts the work in the background and passes on what it finds |
| `src/reader.js` | does that work: finds the face, cuts it out, asks the network, stretch after stretch |
| `src/network.js` | runs the neural network |
| `src/background.js` | keeps the work in the background under the page's own rules |
| `src/face.js` | which part of the picture is read, and how it is made small |
| `src/heart-rate.js` | from pulse waves to one heart rate, or none |
| `src/median.js` | the middle one of several numbers |
| `src/problem.js` | the reasons why a reading can't start or go on |
| `src/lines.js` | draws the line from the face to the number |
| `src/language.js` | switches between English and Polish |
| `tools/serve.js` | shows the page on your own computer |
| `tools/to-onnx.py` | turned the network into a file that browsers can run |
| `tests/` | what the page promises, checked in a real browser and against the project's app in Python |

## Licences

| Part | Licence |
|---|---|
| Everything not named below | [Apache 2.0](LICENSE) |
| `model/`: the neural network PhysNet v3, from the CRVSE project | [CC BY-NC-SA 4.0](model/README.md), no commercial use |
| `vendor/mediapipe/`: Google's MediaPipe Tasks Vision 1.5.0 with its face landmark model | [Apache 2.0](vendor/mediapipe/LICENSE) |
| `vendor/onnxruntime-web/`: Microsoft's ONNX Runtime Web 1.31.1 | [MIT](vendor/onnxruntime-web/LICENSE), with [notices](https://github.com/microsoft/onnxruntime/blob/v1.31.1/ThirdPartyNotices.txt) for the work of others in it |

The files in `vendor/` are unchanged copies, so the page needs no other site.
