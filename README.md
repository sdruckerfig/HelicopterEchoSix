# ECHO SIX

*Watch your own six.*

**[Play ECHO SIX on GitHub Pages](https://sdruckerfig.github.io/HelicopterEchoSix/)**

Choose **Play Now** to start Black Rain. Press **W** or tap **Cruise** to leave the hangar. Press **P** or tap the camera to switch to the cockpit.

[![Vesper X6 approaching the waterfall in Black Rain](checks/chrome-dec13-falls.jpg)](https://sdruckerfig.github.io/HelicopterEchoSix/)

A Vite and TypeScript game. The player needs a modern WebGL 2 browser. The static build includes the renderer, aircraft, score, compressed textures and fonts. No service, login, CDN or private key is required during play.

## Run and deploy

Each push to `main` runs the [Pages workflow](.github/workflows/pages.yml). GitHub Actions installs the locked dependencies, runs the tests, type-checks the project and builds the game. Only `dist/` is published. To redeploy the current version, select **Actions → Publish ECHO SIX → Run workflow** on `main`.

Use Node 22.12+ and npm. Run `npm ci`, then `npm run dev`. Open the printed local URL. The development-only `/preview.html` page provides phone and tablet iframe sizes for manual layout checks.

- `npm test` runs the flight, input, camera and arcade effects tests with Node.
- For a phone or tablet on the same private network, run `npm run mobile` on the host computer. Scan the QR code in the terminal or open the printed local URL. The command also creates `ECHO-SIX-mobile.png`. Keep the process running and the computer awake. On hosts with several network adapters, set `MOBILE_HOST` to the private IPv4 address of the desired adapter. For access off the local network, deploy the static files over HTTPS.
- `npm run build` type-checks and creates `dist/`. Run `npm run preview` to serve that build for a final check.
- Upload **the contents of dist** to a static web directory with index.html at its root. Relative URLs support subdirectories. Serve over HTTPS for controller and device features. Serve JS as JavaScript, GLB as model/gltf-binary, MP3 as audio/mpeg and WebP as image/webp. Enable Brotli or gzip. Revalidate index.html and public assets when updating. Hashed files under assets can be cached long term.
- Saves use localStorage key `x6-v1` per browser origin. A new host, private browsing, or clearing site storage can reset progress. No account sync.

## Difficulty

Use **Difficulty** on the title screen or change the setting for the next launch in Settings. Your previous scores and ghosts are in Story. Each difficulty has its own records. Credits, aircraft upgrades, finishes and completed missions carry over. Free Flight stays open for practice.

| Black Rain | Story | Pilot (default) | Ace |
|---|---|---|---|
| Course | Original assisted course | 18 challenges | 18 tighter challenges |
| Speed gates | None | 222 km/h | 258 km/h |
| Steering | Guided | 36 m opening | 28 m opening, can overshoot |
| Train deadline after falls | None | 112 s | 96 s |
| Escape deadline | 112 s | 78 s | 66 s |
| Damage per hit before upgrades | 16 | 23 | 34 |
| Continuous Fire before cooldown | Unlimited | 4 s | 3 s |

Black Rain on Pilot and Ace tests eight banked openings, four speed gates and six swarms. Earn Platinum by finishing in under 3:10 with zero hull hits, missed challenges or retries. A perfect run over that time can still earn Gold.

- **Green opening** — Start turning early. Hold A or D, move the stick, or hold the appropriate arrow on the touch screen with Cruise engaged. With route assistance on, release when the white marker enters the green band. The gauge shows where you are steering. The aircraft still needs time to get there. On Ace you can turn too far.
- **Orange ring** — Hold Burn or Shift through the ring. It turns green when you reach the required speed.
- **Red ring** — Respond to the swarm before you reach the ring. Watch the heat bar on the loadout. Overheating stops Fire for three seconds across all profiles. Burst firing leaves time to cool.
- **Blue and amber relays** — The train deadline stops at the rescue. Use the six-second Echo to synchronize the two relays. The escape countdown starts when you pass the machine.

## First sortie

Select Play Now. Hold W or drag the left thumb up to launch. Cruise (X) latches forward flight. With route assistance, center steering to follow the canyon. Bank through the green openings yourself. Release movement to hover with Cruise off. At the falls, Afterburn unlocks. Follow the gate instructions. When you reach the train, cross the blue ring before pressing Echo. Fly through amber within the synchronization window. The duplicate must actually revisit blue. A missed pair returns you to the approach. Finish the timed canyon escape for a rating and credits.

Hold **Fire** once you leave the hangar. Tap the loadout name to pause and choose from 12 arcade profiles and two defensive actions. The adjacent arrows switch families. The side panels retract automatically. Chaff and Flares have their own buttons and cooldowns. Select Free Flight and hold Fire to summon practice drones. All equipment and effects are fictional.

| Action | Keyboard or mouse | Standard gamepad |
|---|---|---|
| Move and steer | W / S, A / D | Left stick |
| Altitude | Space / Ctrl | RT / LT |
| Look around | Mouse | Right stick |
| Afterburn | Shift | RB |
| Echo | E | A |
| Context ability | Q | B |
| Cycle in free flight / arcade | F | LB |
| Fire | Hold primary click or Z | X |
| Loadout menu | L or click the current selection | — |
| Switch family | V or Tab | D-pad right |
| Cycle guns, cycle missiles and rockets, select laser | 1, 2, 3 | — |
| Chaff, flares | B, N | D-pad left, down |
| Toggle Pilot view and the last exterior view | P | — |
| Cycle Chase → Pilot → Wide chase | C | Y |
| Restart | R | View |
| Pause | Esc | Menu |

Settings include an optional altitude slider, thumb layout swap, control size and opacity, and forced touch controls for hybrid screens. Audio starts on interaction. Backgrounding pauses the sortie.

## First-person flight

Tap the camera beside Pause once from Chase, or press **P**. You can also select **Pilot view · First person** while paused. To start in the cockpit, choose **Settings → Camera → Pilot · First person**. The last camera you use becomes your preference for the next flight in that browser. The camera setting is independent of difficulty.

Move the mouse, use the right stick, or swipe an empty area opposite your flight thumb to look through a side window. Release to let the view settle forward. Touch controls stay available as you look around. On a phone, rotate to landscape for a wider field of view.

The left display shows rotor speed, load, hull condition and power. Read bank, pitch, speed, vertical speed and height above terrain on the center display. The right display tracks heading and upcoming waypoints. The windscreen repeats key data so you can keep your eyes on the route. The compass briefly gives way to flight notices.

See the [desktop cockpit](checks/cockpit-desktop.jpg), [landscape phone](checks/cockpit-burn.jpg), and [portrait phone](checks/cockpit-portrait.jpg) captures from Chrome.

## Flight behavior

The Vesper pitches down to accelerate and raises its nose to brake. Allow space to slow down. Fast banked turns need more room than slow turns. At low speed the same input turns the aircraft in place. Use the altitude slider to climb and descend, or leave the automatic clearance system in charge.

To fly without automatic steering, turn off **Route assistance** in Settings. Free Flight has no course guidance. Stabilization, altitude hold and predictive ground clearance remain active. With route assistance enabled, the autopilot follows the baseline course. At bank gates your steering moves the intended crossing point. The same physical model governs the actual flight path.

The simulation runs at 60 Hz. It integrates attitude rates, velocity and position in metres and seconds. Rotor load, RPM, ground effect, translational lift, aerodynamic drag, sideslip, wind and terrain contact affect motion. The flight model is tuned for gameplay. It has no measured airframe data or blade-by-blade simulation. Afterburn and temporal abilities deliberately allow extraordinary maneuvers.

## Radio dialogue

Open **Settings → Radio check** from the title screen to audition NOVA, Reyes, Jax and the Curator. [Listen to the four voices](checks/echo-six-radio.mp3). Radio volume is independent of the music level. Dialogue audio and subtitles have separate switches.

The game ships with 17 mission lines and six coaching tips rendered locally with Kokoro. Each take is a clean mono MP3. Web Audio adds the character's radio sound, including the brief opening and closing squelch. The soundtrack and flight effects become quieter during speech. If a recording fails, the game tries device speech, then continues with timed captions when enabled.

Select **NOVA debrief** on the flight report for a spoken tip. On supported devices with an installed English model, the [Chrome Prompt API](https://developer.chrome.com/docs/ai/prompt-api) picks one eligible recording from a short summary of the flight. No microphone, cloud service, player identifier, full flight path or model download is needed. The game uses the flight statistics directly if the model is missing, fails, takes too long or has only one suitable tip. Leaving the report cancels the request. **Replay tip** repeats the same recording.

### Replace the recordings

`src/dialogue.json` defines the line, delivery, trigger, priority and filename. For ElevenLabs or studio recordings, use voices and output you have permission to distribute. Export clean MP3s with no radio effects, trim silence, match levels near −19 LUFS and use the exact lower-case filenames under `public/voices/`. Restart Vite or rebuild after changing files. The build fingerprints the clips individually. Keep credentials outside the project and browser bundle.

To recreate the included takes, use Python 3.12, FFmpeg with libmp3lame and the [Kokoro ONNX model-files-v1.0 release](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0). Put `kokoro-v1.0.onnx` and `voices-v1.0.bin` in a separate directory outside the repository. In a Python virtual environment run

```sh
python -m pip install kokoro-onnx==0.4.9 scipy pyloudnorm
python scripts/voices.py /path/to/models /path/to/new-takes
```

Add `--trigger welcome` to render one line. Review the new takes before copying them into `public/voices/`. The model and Python packages are only needed to regenerate recordings.

## Source map

- `src/main.ts` manages menu, flight, pause, replay, results, controls and persistence.
- `src/sim.ts` holds the 60 Hz simulation, campaign, score, six-second ring history and 5 Hz personal best recordings.
- `src/challenge.ts` sets difficulty rules, deadlines and record keys. `src/slalom-view.ts` draws the bank gates.
- `src/dynamics.ts` computes flight forces, attitude, rotor response, clearance and contact.
- `src/combat.ts` tracks arcade encounters, movement and surface contact. `src/bay-art.ts` animates the Vesper's retractable panels. `src/energy-view.ts`, `src/vapor.ts` and `src/wake.ts` draw flashes, smoke, trails and impacts.
- `src/controls.ts` merges simultaneous pointer IDs, keyboard and gamepad.
- `src/view.ts`, `landscape.ts` and `detail.ts` own the WebGL scene, animations, terrain streaming, shaders and adaptive rendering.
- `src/perspective.ts` places the camera at the pilot's seat. `src/cockpit.ts` renders the 3D cabin, `src/instruments.ts` draws its displays, and `src/flight-glass.ts` draws the windscreen overlay.
- `src/sound.ts` mixes dialogue, score and mechanical effects. `src/radio.ts` handles the voice queue and clip cache, `src/radio-dsp.ts` shapes the radio sound and `src/debrief.ts` selects post-flight tips.
- Rebuild the original aircraft using `node scripts/model.mjs` and the three music stems using `python3 scripts/score.py` with NumPy and FFmpeg with libmp3lame. These generators are optional. Static assets are already in public.

See [development and verification notes](DEVELOPMENT.md) for scope and device coverage. The package includes third-party license notices in `public/NOTICES.txt`. The title uses an illustrated hangar with animated atmospheric layers. The Hangar menu and flight use the live GLB. Forests, buildings, clouds, cockpit, water and storm effects use real-time approximations. The story missions share the checkpoint engine, with shorter contextual objectives instead of independent simulation systems for each rescue.
