# ECHO SIX development record

## Radio voices and NOVA debrief · December 13, 2026

The game ships with 23 mono MP3s, including six coaching tips. The total encoded voice payload is 733,012 bytes. The loader warms the first two lines, requests other recordings as needed and caches at most eight decoded takes. Original voice blends, pacing and alternate readings are in `scripts/voices.py`. The four [radio samples](checks/echo-six-radio.mp3) use the same signal processing as the game. No ElevenLabs credits or credentials were used.

- Verified encoding, clip coverage and speech transcriptions offline. Regenerated the evacuation and escape calls for clarity. Signal checks covered 24, 44.1 and 48 kHz. The game lowers music and effects during audible dialogue and leaves their levels alone for silent captions.
- All 82 Node tests passed. Radio tests cover interrupted playback, resets, stale downloads, late completions, disabled audio, device voice fallback, Echo timing and the rescue exchange. Debrief tests cover unsupported devices, cancellation, timeout, model output constraints and the statistics fallback.
- Used the OpenAI Browser plugin in desktop Chrome for title-screen previews, switching voices mid-line, mute, phone portrait and landscape layouts and flight announcements. Tested the flight-stat fallback in the tablet layout. A direct local Black Rain run produced a recorded turn tip from Chrome's installed model after 8.8 seconds. The final deadline is 10 seconds. Results stay interactive while the model starts. The request only runs when the user selects NOVA debrief.
- No physical mobile speaker, headset or non-Chrome listening tests were performed.

## Black Rain on the release build · December 13, 2026

Completed Black Rain on Pilot using only on-screen controls in an 844 × 390 desktop Chrome viewport. The [Silver result](checks/chrome-dec13-result.jpg) showed 03:44, 23 gates, 15 of 18 challenges, three hull hits, zero retries and 52,502 points. After a reload, the Campaign menu retained the medal, time and score. The run used an isolated local copy of the production build. Pausing cleared Cruise, so resuming forward flight required tapping Cruise again.

## Flight effects and dialog scrolling · December 12, 2026

The Vesper's moving panels and flashes share one animation. Short bursts can miss a moving drone. Travelling effects stop at terrain and leave spray, dust or snow. The cockpit reflects nearby flashes, and camera movement settles without changing the flight path. Reduced motion disables the camera kick. Web Audio layers the new effects and changes their mix in Pilot view. The encounter rules and aircraft equipment are fictional.

The dialog heading, close control and footer actions stay visible. Only the middle section scrolls. Opening a panel resets the scroll position and moves focus into that section for keyboard navigation.

- All 66 Node tests passed, including eight added for animation alignment, missed shots, motion, camera recovery, surface effects and rendering capacity.
- Checked Storm Fjord in desktop Chrome through the OpenAI Browser plugin at 844 × 390 and 1024 × 768. Switched between Pilot and Chase, used the on-screen controls, and checked the effects during flight. See `checks/effects-*.jpg`.
- Checked scrolling, focus, Back and Resume from the main menu and Pause. Layout checks included desktop, tablet, phone portrait and phone landscape down to 568 × 260. See `checks/dialog-*.jpg`.
- These were desktop browser viewport checks. Physical iOS and Android devices, other browser engines and speaker playback remain unverified for this revision.

## Pilot camera · December 12, 2026

The first-person eye follows the Vesper's orientation and clears sloping terrain. Head movement pivots around the seat. The pilot compensates for part of the airframe pitch and bank to keep the course visible. The aircraft exterior stays visible during showroom and replay shots. The cockpit uses a separate depth pass, batched geometry and one shared instrument texture that refreshes at up to 15 Hz on mobile and 24 Hz on desktop. The windscreen overlay tracks the camera independently of dynamic rendering resolution.

- All 58 Node tests passed. New coverage includes saved camera values, cycling, exterior view recall, head rotation, seat position, terrain clearance, keyboard repeat, gamepad button edges and independent steering and head movement.
- Desktop Chrome through the OpenAI Browser plugin ran the production game in Black Rain and Solstice Keys Free Flight. Checked the camera button, Pause shortcut, Settings selection, P and C, movement, banking, restart, reload and switching modes. The camera remained set to Pilot. Chrome logged message-channel warnings as errors during reload. No failure in flight or save restoration accompanied them. The game has no browser extension messaging code.
- At 844 × 390 with on-screen controls, Cruise and Burn cleared the waterfall and speed gate in Pilot view. Checked the bank prompt and layout at 390 × 844, 320 × 568, 568 × 260 and 1024 × 768. The browser check covered the opening gates. The full Black Rain touch runs in this revision used the Node input fixture. See `checks/cockpit-*.jpg` for browser captures.
- Phone and tablet checks used desktop Chrome at those viewport sizes. Physical iOS Safari, Android Chrome, gamepad hardware and other browser engines remain unverified for this revision.

## Difficulty and replayability

### Balance findings

The original assisted course allowed a forward-only run with one timed Echo activation to earn Gold in 223.88 s. The unmodified hull finished at 52%. Holding Fire raised the score to 80,257 with full hull. That route is preserved in Story.

Pilot is the new default. Banking changes the intended crossing point of the assisted flight path. The physics engine must carry the aircraft through the aperture. Ace allows oversteer. The course now checks speed, banked openings and swarms, with deadlines before and after the Echo relay. Hull repair is limited, heat is shared across arcade profiles, and a miss breaks the streak. The report lists challenge accuracy, retries and impacts. Arcade time awards decrease every ten gates until the sixth stage. See README for thresholds.

### Difficulty revision verification

- All 50 Node tests passed. The suite covers all four campaign routes and a seeded daily route at both new difficulties, Arcade beyond 30 gates, passive losses, correct and excessive turns, heat and cooldowns, and two independent touch IDs completing Pilot with all 18 challenges. Cruise with one Echo activation now loses before the train on both Pilot and Ace. Constant Burn and Fire without steering also fails.
- In desktop Chrome through the OpenAI Browser plugin at 844 × 390, Black Rain on Pilot finished in 03:30, Gold, with 105,736 points, 23 gates, 12 drones, 18/18 challenges, zero hull hits and zero retries. Only the on-screen controls were used, including Cruise, the bank arrows, Burn, Fire, Chaff, Flares and Echo. The production preview logged no warnings or errors during this run.
- The 1024 × 768 Ace keyboard check crossed the speed gate and the first bank with full hull. Holding the next turn too long produced the opposite correction prompt, then a missed opening and 66% hull. An earlier Ace run that ignored the first three challenges lost in 46 s. The campaign picker retained the earlier 61,570-point Story record separately from the new Pilot record.
- Menu checks included 320 × 568, 390 × 844 and 568 × 260. The captures in checks/pilot-*.jpg and checks/ace-*.jpg show this revision in desktop Chrome. Phone and tablet layouts are CSS viewports. Physical iOS and Android browser testing remains outstanding.

## Flight dynamics and mobile revision

Flight now integrates pitch and roll rates, yaw, thrust along the rotor axis, gravity, drag, wind, collective lag and governor response at 60 Hz. The Vesper pitches forward under acceleration, flares during braking, keeps velocity through heading changes and sheds energy on hard slope contact. Ground effect and translational lift alter rotor demand. Route assistance steers by commanding bank and speed. Cockpit RPM, rotor sound, blade blur, chase camera and surface wash react to flight conditions.

The flight model is an assisted game approximation. The vehicle, high-speed configuration and combat effects are fictional. No flight-test data or hardware simulator was used for calibration. Collision response uses the terrain height field and scripted hazards. Individual trees, city buildings and debris do not have full rigid-body collisions.

### Reproducing the handling measurements

Run `npx tsx scripts/handling.ts` after `npm ci`. Each case starts at 100 m over Solstice Keys in Free Flight with route assistance off. After 15 s at constant input the braking run releases the stick, while a separate turn run maintains forward input and applies 70% turn for 4 s. Braking ends below 1 m/s forward speed. The turn estimate divides distance traveled by heading change in radians, so it includes roll-in.

| Entry speed | Brake time | Forward travel | Effective turn radius |
|---|---|---|---|
| 16.2 m/s | 2.90 s | 26.4 m | 40.7 m |
| 32.4 m/s | 5.48 s | 93.2 m | 157.7 m |
| 54.0 m/s | 8.48 s | 228.6 m | 436.4 m |

### Mobile and arcade changes

- Added a floating stick dead zone, independent multi-touch actions, mirrored controls, pointer cancel recovery, touch detection on hybrid hardware, independent size and opacity settings, and lower graphics budgets for high-DPI devices.
- Added 12 selectable arcade profiles, including a single continuous laser, plus two defensive actions. The active selection is saved. Bot hits, scores, short taps, long holds, deployment, automatic stow and cooldowns are simulated. Pending hits lose their bot when a wave clears.
- Added a private network preview command and QR code. Only the production output is served by the mobile script.

### Verification before the difficulty update

- `npm run build` passed with a Three.js chunk size advisory. `npm test` passed all 35 tests, including an isolated run using two simulated touch IDs, an independent full mission with firing, all 14 arcade actions, relay retry logic, and fixed-step flight physics. Additional simulations covered the four campaign routes and daily route with four Afterburn patterns. All finished without a retry. Arcade continued for five simulated minutes.
- Using the OpenAI Browser plugin in desktop Chrome, the production build completed all 23 Black Rain gates at 844 × 390 using the on-screen controls only. Cruise, Fire, the loadout menu, Burn, Echo, Chaff, Flares and Pulse were used. The duplicate synchronized the two rings, the final swarm caused a hull hit, then the replay and Gold report appeared. The run took 03:33, cleared 22 drones, scored 61,570 and earned 915 credits. Reload retained the Aviator rank. See `checks/mobile-rating.jpg`, `checks/mobile-echo.jpg` and `checks/mobile-options.jpg`.
- Other production layout checks included 390 × 844, 320 × 568, 568 × 260 and 1024 × 768. Checked left-handed mode with the altitude slider, resizing and resuming. A separate desktop flight verified keyboard climb, turn, Cruise, firing, cockpit view and return to hover. In the cockpit the speed fell from 149 km/h to zero and rotor speed returned from 383 to 390 RPM. No error or warning was logged on the production game tab.
- Viewports were desktop Chrome frames. Browser actions used the visible controls. Simulated multi-touch tests exercise the Pointer Events handlers directly. The browser plugin did not expose physical iOS or Android browsers. Hardware performance, mobile Safari, Android Chrome, desktop Safari, Firefox, Edge, device haptics, physical controllers and phone-call interruptions remain unverified.
- This earlier build used device speech with optional imported ElevenLabs MP3s. The cinematic title is an animated illustration. The separate Hangar view uses the live 3D aircraft.

## Original build history

### Phase 1 · Aircraft and flight

- Built the GLB from a longitudinal loft with separate moving assemblies and batched materials. The model, terrain and camera use metres. Forward motion increases distance along negative world Z.
- Implemented 60 Hz simulation, terrain anticipation, camera lag, optional route guidance, pointer capture, keyboard and standard gamepad mapping. Cruise is optional.
- Fixed the first Chrome check where the drawing buffer exceeded the CSS viewport on a high-DPI screen.

### Phase 2 · Sound, weather and temporal flight

- Built the Web Audio mix with a synthesized blade pressure loop, turbines, gearbox tone, filtered noise, ducking, effects and three synchronized 32-second music stems.
- Added an independent 360-pose buffer and a display trail. The 5 Hz personal best recording is separate from the interactive 60 Hz Echo.
- Added weather, mist, water reflections, low-level rotor wash, boost transformation and phase effects.

### Phase 3 · Black Rain

- Implemented 23 stages, a live blue and amber relay pair, retry approach, evacuation train, the Curator machine, timed escape, threats, score screen and orbit replay.
- Replaced simple cone trees with branched crossed cutouts and the initial translucent waterfall with a moving two-layer shader, foam and overhang.
- Finished the mission in Chrome at 844 × 390 using the on-screen controls. This first browser pass scored 46,556 in 03:08 and awarded 765 credits and Gold. The replay, paint unlock, rank persistence and hangar were observed. This pass preceded the additional escape swarms and final cockpit changes.

### Phase 4 · Progression and modes

- Glass Tide introduces phase barriers and rescues. White Current uses electrical storm gates and swarms. Night Circuit is a timed urban race. Arcade, Free Flight and a UTC daily trial are available directly or via Campaign.
- Four-character dialogue lives in src/dialogue.json. Speech uses the local browser capability or imported MP3s. No ElevenLabs voice files are included.
- Best scores, replay poses, rewards, finishes, upgrades, recorder discoveries and preferences live in localStorage.

### Phase 5 · Optimization and verification

- Terrain cells stream near the aircraft. Quality controls cell detail, vegetation, water, shadow budget and resolution. Clouds and rotor wash share sprite textures. Materials and meshes are reused across frames.
- Production assets are local. Vite embeds the optional voice file list when it starts. Restart Vite after adding MP3s.
- The OpenAI Browser plugin was used for all Chrome navigation, interaction and screenshots. No browser driver is needed for the Node tests.
- Viewport checks included desktop, 1024 × 768, 844 × 390, 390 × 844 and 320 × 568. These are CSS pixel sizes on desktop Chrome. The production pointer handlers also received synthetic simultaneous touch IDs in an isolated Node fixture. This does not measure hardware multi-touch latency.
- Initial production keyboard pass in Chrome completed all 23 gates in 03:08, Gold, 38,377 points, 683 credits. The first escape pulse dispersed a swarm for 800 points. Missing later windows reduced hull to 68% and reset the multiplier. Reload preserved the Aviator rank. The screenshots without a mobile prefix are from the initial build.
- The browser log contained a message about an asynchronous listener closing its message channel, with no game stack. It did not prevent completion or saving. No WebGL shader failures were observed in the production run. The production build reports a size advisory for the 581 kB Three.js chunk (147 kB gzipped). The full static ZIP is approximately 2.7 MiB.
- At that stage 14 Node tests passed, including all campaign routes, the daily route, arcade continuation, a missed synchronization and successful retry, a 360-sample replay, phase barriers, swarms and a two-pointer completion.
- Real iOS Safari, Android Chrome, Safari desktop, Firefox, Edge, physical controllers, real phone-call interruption, hardware vibration, throttled GPU frame rates and imported ElevenLabs audio were not tested. The flight effects and score are synthesized. No real helicopter recordings are included. The live Hangar orbits the 3D aircraft. The main title uses a separate cinematic illustration with atmospheric animation.
