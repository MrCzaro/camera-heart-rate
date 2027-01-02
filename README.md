# Camera heart rate

**Open it: [mrczaro.github.io/camera-heart-rate](https://mrczaro.github.io/camera-heart-rate/)**

[![Lines run from the face and the chest of a grey figure to three numbers: 72 beats, 72 beats and 15 breaths a minute.](preview.png)](https://mrczaro.github.io/camera-heart-rate/)

A web page that reads your heart rate from your camera in 30 seconds and your breathing in 60. Everything happens
inside your browser: your video stays on your device and is never saved. In English and Polish.

It reads your heart rate in two ways, with a neural network and with a formula, and your breathing from the movement of
your chest. It checks whether each number can be trusted, and shows the waves it reads them from. On a phone it can also
read the heart rate of somebody else, through the camera on the back.

It comes from the [CRVSE project](https://github.com/MrCzaro/QualityPhys---CRVSE-Project), which trained the neural
network and measured how well it does. It is a research demo, not a medical device.

## Where it works

On a computer in Chrome or Edge, on Android in Chrome, on an iPhone in Safari, with iOS 18 or newer. So far it has been
tried in Edge on a Windows computer, and with the cameras on both sides of a Pixel 8 and an iPhone 16. The first visit
loads about 14 MB.

Put a phone on its side and lean it against something: the network learned from pictures that are wider than high, and a
hand is never still.

To see how a new device copes, add `?report` to the address. Below the numbers the page then writes how many pictures came
and how many were lost, how long each part of the work took, and what went wrong, if anything did. There is no picture in
it, and it stays on the page.

## Measuring somebody else

On a phone or a tablet there is a second button, for the camera on the back. You hold the phone, or put it on a stand, and
see the other person on the screen. Keep their face in the red frame for 30 seconds, and don't talk.

It gives the heart rate only: in a hand a phone sways as slowly as a chest does, so the breathing could not be told from it.
Ask the person first, and measure adults only: it has been tested on nobody else.

No hand is quite still, so the page follows the face from picture to picture. To see whether that is enough, the 56 videos
in the second row below were shaken on the computer as by an unsteady hand. 53 of them still got a number, with an average
error of 3.9 beats a minute. Without following the face only 9 did, and all of these were wrong. Then came real hands:
8 readings of two people, with a Pixel 8 and an iPhone 16, were all within 1 beat of a finger oximeter.

## How accurate it is

| Videos of people who sat still | Got a number | Average error |
|---|---|---|
| Filmed like those the network learned from, but of other people | 58 of 60 | 0.5 beats a minute |
| Filmed by another laboratory | 55 of 56 | 3.6 beats a minute for the 54 whose wrist sensor was clear too; 10 of them were more than 5 beats off |

These are readings of 30 seconds, as on this page, taken by the project's Python app. That the page also follows the face
leaves them as they are. The network's [own page](https://huggingface.co/MrCzaro/hr_physnet_v3) says whose videos they
are. Its errors, 0.32 and 3.84, are those of whole videos, one and three minutes long. The two people of the 60 who got no
number both had dark skin.

Live it has hardly been tested: 21 readings of two people at rest, on a computer and both phones, were all within 2 beats
of a finger oximeter. Their hearts beat 57 to 74 times a minute; a faster one has not been tried.

The project's Python app still uses this network's predecessor, v2. This one, v3, is closer to the reference, but fell one
reading short of the rule fixed for replacing v2.

## How it reads your heart rate

1. The camera takes 30 pictures a second. The page finds your face and puts a red frame around it, which then stays put.
2. It cuts your face out of every picture and makes it 72 pixels wide and high. No head is quite still, and no hand that
   holds a phone. So the page measures how far the face has moved since the first second, and how much nearer it has come,
   and cuts there. In the small pictures the face then keeps its place and its size.
3. The neural network looks at about 5 seconds of these small pictures at a time and draws the pulse wave it sees in
   your skin's colour.
4. The strongest rhythm in a wave is one reading. In 30 seconds the page takes up to ten and shows the middle one. If
   fewer than half of them are clear, it calls the number rough; with too few, it shows none.

The smaller number below comes from POS, a [formula](https://doi.org/10.1109/TBME.2016.2609282) from 2017 that has
learned nothing. It takes only the average colour in the middle of each small picture. A heartbeat changes the green in it
more than the red, while a lamp or a movement changes all colours alike, so the right mixture of the three keeps mostly
the pulse. Its rate is then read in the same way. It is there to compare: when both are sure and still differ, something
is off. That they agree is a good sign but no proof, as both see the same pictures.

The arithmetic is that of the project's own app in Python, and the tests compare the two. Two things are new: the page
follows the face, and when a busy computer hands over pictures late, or loses some, it allows for the time each one was
really taken.

## How it reads your breathing

This part is an experiment. It needs no neural network, but a whole minute.

1. The page puts a blue frame around everything below the red one, where your chest should be. If too little of it
   shows, the page asks you to sit further back. After 8 seconds it begins without it, and reads the heart rate alone.
2. It makes that part of every picture 160 pixels wide and takes the average over each tenth of a second.
3. As a chest rises and falls, some spots in the picture get lighter while others get darker. The page looks for the five
   strongest patterns of such changes in the whole minute and reads the one with the clearest rhythm, from 6 to 42 breaths
   a minute.
4. It also measures how far the chest moves up and down, and reads that rhythm too. You see the first number only if its
   rhythm is clear and the two are within 2 breaths a minute of each other. Otherwise the page says that the breathing is
   unclear.

The CRVSE project compared the first way with a belt around the chest, on a laboratory's videos of people who sat still:
in 54 of 56 recordings it was within 2 breaths a minute. That the second way has to agree is a stricter rule of this
page. With it 46 of those 56 get a number, and all 46 are within 2 breaths of the belt. But the rule was chosen after
that comparison, so it still has to prove itself on new recordings.

One thing can still fool it: a lamp that slowly gets brighter and darker, at the pace of a breath.

## What the lines show

The waves on the lines are the real ones, a little late.

- **Red** is the pulse wave the network sees, and **pink** below it that of POS. The page reads whole stretches of
  pictures, so both come about 6 seconds after your heart. The same beat stands in both, one right below the other. The
  less clear a pulse is, the flatter its wave.
- **Blue** is your chest as it rises and sinks, about half a second late. It runs at a third of the speed, because a breath
  takes longer than a beat.

When the camera is off, the lines keep the last seconds. If your device is set to show less movement, they stay flat until
then.

## When it gives a rough number, or none

A wrong number is worse than none, so the page checks every reading. It tells you at once what is wrong, while you can
still put it right.

| What it checks | The number is rough when | There is no number when |
|---|---|---|
| Your face stays in the red frame: 12 looks in 30 seconds | 1 or 2 looks miss it, or a small part of it is outside | 3 looks miss it, or more than half of it is outside. The reading ends at once |
| You hold still, and so does the phone | | your head goes back and forth in the picture, at a pace a heart could have, by about 2% of its size if it does so regularly, or 4% if not. The reading ends after the 30 seconds |
| You are alone | someone else's face is at least half as wide as yours | |
| The camera is fast enough | it takes 20 to 27 pictures a second, or more than 33 | it takes fewer than 20 |
| The picture is wider than high | it is not, as on a phone held upright | |
| Your pulse is clear: 10 readings in 30 seconds | fewer than half of them are, or they lie far apart | fewer than 3 are |
| Your device keeps up | it loses more than a tenth of the pictures, or has time for fewer than half of the readings | it loses more than a third, or has time for fewer than 3 readings |
| The two methods agree | POS is sure of its number too, and it is more than 5 beats away | |

Breathing has its own checks, over the whole minute. It does not mind a slower camera, or a phone held upright.

| What it checks | Breathing is rough when | There is no number when |
|---|---|---|
| Your chest shows | | less than 8% of the picture's height is left below the red frame |
| Your face stays in the red frame: 24 looks in 60 seconds | 1 to 4 looks miss it, or a small part of it is outside | 5 looks miss it, or more than half of it is outside |
| You hold still | | your head moves as much as in the table above |
| You are alone | someone else's face is at least half as wide as yours | |
| The camera is fast enough | | it takes fewer than 16 pictures a second |
| The movement is clear | | the rhythm is not, or the two ways to read it do not agree |

The minute begins only when your face fits in the picture, with some room around it, and keeps still for a moment. If
you hold a phone upright, the page asks you to turn it first; after 8 seconds it begins as it is. Turning it later ends
the reading. If breathing can't be read anyway, the camera goes off after the 30 seconds.

All limits but one are those of the project's Python app, where they were set on recordings of people at rest; that the
two ways to read the breathing must agree is new. The network can take the rhythm of a nodding head for a pulse and be
sure of it; that is why movement is checked separately.

## Nothing leaves your device

A rule in `index.html` (its content security policy) has the browser refuse to send or load anything beyond this
page's own files. The tests try to get past it. The small pictures of your face and chest are kept in memory only while a
reading lasts.

One of the libraries, MediaPipe, would tell Google once a minute how much it is used, though never send a picture. The
page stops that too.

## Run and test it yourself

You need [Node](https://nodejs.org) 24.2 or newer, and Chrome or Edge.

    npm start

Then open the address it prints. Only your own computer can reach it. For the tests:

    npm install
    npm test

The page itself needs no packages. `npm install` fetches only Playwright, which drives the browser in the tests. If the
tests say the browser is missing, run `npx playwright install chromium` once. They never use your camera: the browser
shows them a drawn person with a known pulse and breath, who may also nod, leave or come too near. Some take a reading as
long as a real one, so give them a minute or two.

To try your own copy on a phone in the same Wi-Fi, you need a certificate, because a phone lets a page use its camera only
at a secure address (https). [mkcert](https://github.com/FiloSottile/mkcert) makes one for the address of your computer.
Keep it in a folder of its own, outside this one, and name that folder:

    node tools/serve.js path/to/the/folder

Then open the address it prints on the phone. It warns you first, as it doesn't know who made the certificate.

## What is inside

| File | What it does |
|---|---|
| `index.html` | every word and part of the page, in both languages |
| `style.css` | how it looks |
| `preview.png` | the picture above, which a chat also shows with a link to the page |
| `src/page.js` | brings the parts below together |
| `src/camera.js` | turns the camera on and off, and says why when it can't |
| `src/reading.js` | one reading, from Start until the camera is off |
| `src/numbers.js` | what the page may show by now, and why a number is rough or missing |
| `src/pulse.js` | starts the work in the background and passes on what it finds |
| `src/reader.js` | does that work: finds the face, cuts it out, asks the network, stretch after stretch, and watches the chest |
| `src/network.js` | runs the neural network |
| `src/background.js` | keeps the work in the background under the page's own rules |
| `src/face.js`, `src/chest.js` | which parts of the picture are read |
| `src/follow.js` | follows the face, so that it keeps its place and size in the small pictures |
| `src/heart-rate.js` | from pulse waves to one heart rate, or none |
| `src/pos.js` | the second method: from the colour of your skin to pulse waves |
| `src/breathing.js` | from a minute of the chest to one rate of breathing, or none |
| `src/checks.js` | whether the reading can be trusted, and if not, why |
| `src/motion.js` | how much the head moves |
| `src/shrink.js` | makes a part of a picture small |
| `src/shift.js` | how far something has moved from one small picture to another |
| `src/patterns.js` | the strongest patterns of change |
| `src/rhythm.js` | how fast the strongest rhythm in a signal is, and how clear |
| `src/bandpass.js` | keeps only the rhythms a heart or a chest could have |
| `src/stretches.js` | cuts what was measured into stretches of about 5 seconds |
| `src/median.js`, `src/average.js` | the middle one of several numbers, their average, and how far they spread |
| `src/problem.js` | the reasons why a reading can't start or go on |
| `src/report.js` | how a device copes, for trying a new one |
| `src/lines.js` | draws the lines from the picture to the numbers |
| `src/waves.js` | the waves on them, at the pace of life |
| `src/language.js` | switches between English and Polish |
| `tools/serve.js` | shows the page on your own computer, or on a phone in the same Wi-Fi |
| `tools/to-onnx.py` | turned the network into a file that browsers can run |
| `.nojekyll` | has GitHub Pages publish the files just as they are |
| `tests/` | what the page promises, checked in a real browser and against the project's app in Python |

## Licences

| Part | Licence |
|---|---|
| Everything not named below | [Apache 2.0](LICENSE) |
| `model/`: the neural network PhysNet v3, from the CRVSE project | [CC BY-NC-SA 4.0](model/README.md), no commercial use |
| `vendor/mediapipe/`: Google's MediaPipe Tasks Vision 1.5.0 with its face landmark model | [Apache 2.0](vendor/mediapipe/LICENSE) |
| `vendor/onnxruntime-web/`: Microsoft's ONNX Runtime Web 1.31.1 | [MIT](vendor/onnxruntime-web/LICENSE), with [notices](https://github.com/microsoft/onnxruntime/blob/v1.31.1/ThirdPartyNotices.txt) for the work of others in it |

The files in `vendor/` are unchanged copies, so the page needs no other site.
