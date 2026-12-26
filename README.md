# Camera heart rate

A web page that reads your heart rate from your camera in 30 seconds and your breathing in 60. Everything happens
inside your browser: your video stays on your device and is never saved. In English and Polish.

**Where it stands: step 4 of 8.** The page reads the heart rate in two ways, with a neural network and with a formula,
and checks whether the reading can be trusted. Breathing comes later.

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

The smaller number below comes from POS, a [formula](https://doi.org/10.1109/TBME.2016.2609282) from 2017 that has
learned nothing. It takes only the average colour in the middle of each small picture. A heartbeat changes the green in it
more than the red, while a lamp or a movement changes all colours alike, so the right mixture of the three keeps mostly
the pulse. Its rate is then read in the same way. It is there to compare: when both are sure and still differ, something
is off. That they agree is a good sign but no proof, as both see the same pictures.

The arithmetic is that of the project's own app in Python, and the tests compare the two. One thing is new: when a busy
computer hands over pictures late, or loses some, the page allows for the time each one was really taken.

## When it gives a rough number, or none

A wrong number is worse than none, so the page checks every reading. It tells you at once what is wrong, while you can
still put it right.

| What it checks | The number is rough when | There is no number when |
|---|---|---|
| Your face stays in the red frame: 12 looks in 30 seconds | 1 or 2 looks miss it, or a small part of it is outside | 3 looks miss it, or more than half of it is outside. The reading ends at once |
| You hold still | | your head goes back and forth, at a pace a heart could have, by about 2% of its size if it does so regularly, or 4% if not. The reading ends after the 30 seconds |
| You are alone | someone else's face is at least half as wide as yours | |
| The camera is fast enough | it takes 20 to 27 pictures a second, or more than 33 | it takes fewer than 20 |
| The picture is wider than high | it is not, as on a phone held upright | |
| Your pulse is clear: 10 readings in 30 seconds | fewer than half of them are, or they lie far apart | fewer than 3 are |
| Your device keeps up | it loses more than a tenth of the pictures, or has time for fewer than half of the readings | it loses more than a third, or has time for fewer than 3 readings |
| The two methods agree | POS is sure of its number too, and it is more than 5 beats away | |

The 30 seconds begin only when your face fits in the picture, with some room around it, and keeps still for a moment.

All limits are those of the project's Python app, where they were set on recordings of people at rest. The network can
take the rhythm of a nodding head for a pulse and be sure of it; that is why movement is checked separately.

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
plays them films of a drawn face with a known pulse, which may also nod, leave or come too near. Some take a reading as
long as a real one, so give them a minute.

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
| `src/pos.js` | the second method: from the colour of your skin to pulse waves |
| `src/checks.js` | whether the reading can be trusted, and if not, why |
| `src/motion.js` | how much the head moves |
| `src/bandpass.js` | keeps only the rhythms a heart could have |
| `src/stretches.js` | cuts what was measured into stretches of about 5 seconds |
| `src/median.js` | the middle one of several numbers |
| `src/problem.js` | the reasons why a reading can't start or go on |
| `src/lines.js` | draws the lines from the picture to the numbers |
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
