# Phone test checklist: microphone and AR

What this covers: the two things nobody has tried on real hardware yet. The microphone with the Human Body, and AR placement of the
body (and the solar system) on an Android phone. Tick as you go; the last section says what to send back.

## What you need
- [ ] An **Android phone with Chrome**. WebXR AR does not work in iPhone Safari, so on an iPhone you can only test the microphone.
- [ ] **Google Play Services for AR (ARCore)** installed on the phone (Play Store, "Google Play Services for AR"). Most recent phones have it.
- [ ] The PC and the phone on the **same Wi-Fi network** (not a guest network, and not "client isolation").
- [ ] The PC's local IP address: run `ipconfig` and note the IPv4 address of your Wi-Fi adapter (for example `192.168.1.23`).

## Start it on the PC (two terminals)
1. [ ] Voice server (wait about 20 seconds for the models to load, until it prints `server listening`):
   ```
   cd D:\p1\voice-server
   .venv\Scripts\python.exe server.py
   ```
2. [ ] App over HTTPS on the local network (a phone needs HTTPS for the microphone and for AR):
   ```
   cd D:\p1\solar-system
   npm run dev:ar
   ```
3. [ ] If Windows asks, allow Node.js on **Private** networks (Windows Firewall prompt). If it never asked and the phone cannot connect,
   allow inbound TCP port 5173 for Private networks.
4. [ ] Note the `Network:` URL that Vite prints (`https://<pc-ip>:5173/`).

The voice server only listens on the PC itself; the phone reaches it through the app's `/voice` proxy, so you do not need to open port 8765.

## Open it on the phone
- [ ] In Chrome go to `https://<pc-ip>:5173/`.
- [ ] Chrome warns the certificate is not trusted (it is a self-made development certificate). Tap **Advanced**, then **Proceed**. This is expected.
- [ ] The landing shows Gamma (the orb), a prompt, a Talk button and two buttons, Solar System and Human Body.
- [ ] The status line under Talk reads **Voice ready (STT ...)**. If it says "Voice server offline. Retrying...", the voice server is not running or the proxy cannot reach it.

## Microphone
- [ ] Tap **Talk**. Chrome asks for the microphone: choose **Allow while visiting** (or Allow). The orb should turn to "listening".
- [ ] Say **"open the human body"**. The body opens, and Gamma answers out loud.
- [ ] If you see "Audio is suspended. Tap the page once to enable sound", tap anywhere on the page once, then try again.
- [ ] While Gamma is speaking, the mic is deliberately **deaf** on phones (so she does not hear herself). Wait for her to finish before you speak.
  Note whether she ever cuts herself off or answers her own voice. That would be a bug.
- [ ] Say each and note what happens:
  - [ ] "show the nervous system" shows only the nervous layer
  - [ ] "where is the liver" selects the liver and turns its layer on
  - [ ] "start the living body" (heart, breathing and blood together; the camera should move in, then return when you say "stop")
  - [ ] "start the heartbeat" (the heart pulses), then "faster", then "stop"
  - [ ] "show breathing", then "stop"
  - [ ] "show blood flow" (red and blue cells move, on both arms and both legs)
  - [ ] "show the nerve signals"
  - [ ] "bend the right elbow", "bend the knee", "turn the head left"
  - [ ] "walk" (the skeleton walks in place), then "wave" (the right arm waves), then "stop"
  - [ ] "stop" returns everything to still
  - [ ] "main menu" returns to the landing
- [ ] Try it in a **noisy room** or with the phone a little way from you, and note if it mishears often.
- [ ] Deny test: in Chrome site settings, block the microphone, reload, tap Talk. It should say the microphone failed (the wording may show
  "NotAllowedError"; that is a known rough edge) and the buttons should still work without voice.
- [ ] Without the voice server (stop it on the PC): the page should say it is offline and the Solar System / Human Body buttons should still work.

## AR (Human Body)
1. [ ] Open the Human Body (voice or button). An **Enter AR** button appears (it is hidden if the phone does not support AR; if it never appears,
   see Troubleshooting).
2. [ ] Tap **Enter AR**. Allow the camera when asked. You should see your room and a hint: "Move your phone slowly to find a surface, then tap to place the human body".
3. [ ] Move the phone slowly over the floor or a table until a ring (the reticle) appears on the surface, then tap to place.
4. [ ] The body should appear about **1 metre tall** (scale is 0.05, so the 20-unit body is 1 m). Check it is the right size, sits on the surface,
   and stays put when you walk around it.
5. [ ] Tap a body part (for example the heart or a bone). The info card should appear and the part should be selected. Tap empty space: nothing odd should happen.
6. [ ] The page panel in AR: the layer panel and the animation strip should appear at the top right. Try:
   - [ ] switching a layer off and on
   - [ ] **Isolate** (tap a system's name)
   - [ ] the animation buttons (Heartbeat, Breathing, Blood flow, Nerve signals, Joints) and the speed button
   - [ ] **Move** (re-place the body), then **Exit AR**
7. [ ] Animations in AR: start each one; they should run smoothly. Note any stutter, and how warm the phone gets after a minute of blood flow plus nerve signals.
8. [ ] The skin is a faint ghost shell: check you can see inside the body from the front, and that tapping through the skin picks the organ, not the skin.
9. [ ] Exit AR, then **Home**, then open the **Solar System** and run AR there too (it should still place and tap-select planets as before).
10. [ ] Voice in AR: tap Talk and say "start the heartbeat" while in AR. Note whether the overlay controls and the mic still work together.

## Layout on the phone (no AR)
- [ ] Portrait: the **Layers** button folds the panel; open it; the animation strip is at the top and everything is on screen.
- [ ] Landscape: the panel is short and scrolls; the animation strip is still reachable. The Gamma caption may overlap the panel briefly (known).
- [ ] The **Talk** button, **Home** and **Reset view** are all reachable and not covered.

## Troubleshooting
- Page will not load on the phone: check the same Wi-Fi, the IP, and the firewall step above. Try opening the URL in the PC's own browser first.
- No **Enter AR** button: check ARCore is installed, you are in **Chrome** (not Samsung Internet or Firefox), and the address starts with **https://**. No Chrome flags are needed.
- Voice offline: make sure `server.py` printed `server listening` and that `npm run dev:ar` was started **after** (or at least that the voice server is running now).
- Microphone prompt never appears: the page must be HTTPS. If you used `http://`, switch to `https://`.

## What to send back
For anything that did not work, send me: the phone model and Android version, what you did, what you expected, what happened, and a screenshot or
the exact message on screen. For voice problems also say what you said and what Gamma heard (the "You:" line on screen). I can then fix it with tests.
