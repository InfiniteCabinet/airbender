// Airbender download site - v1.1.0 - 2026-12-08
import { Component } from '@angular/core';

const VERSION = '1.1.0';

@Component({
  selector: 'app-root',
  template: `
    <header>
      <img src="airbender-256.png" alt="" width="40" height="40" />
      <span>Airbender</span>
      <a class="gh" href="#help">Help</a>
    </header>

    <main>
      <section class="hero">
        <div>
          <h1>An airbender arrow on your head, live in Zoom and Meet.</h1>
          <p class="lead">Airbender reads your webcam, tracks your face and paints a glowing blue arrow from the top of your head down to your brows. It shows up as a camera named <b>Airbender</b> that you pick in your video app. You don't need OBS.</p>
          <a class="download" [href]="file" download>
            <b>Download for Windows</b>
            <small>Version {{ version }} · Windows 10 and 11, 64-bit · 30 MB</small>
          </a>
          <p class="alt">Download blocked at work? Get the same installer as a <a [href]="zipFile" download>.zip file</a>. Unzip it, then run <b>Airbender-Setup-{{ version }}.exe</b>. If your company blocks installers altogether, ask IT to install it: it needs admin rights to add the camera.</p>
          <p class="fine">It's free. You can also make yourself bald, turn into a 2D or 3D avatar, add glow, wind and air-blast effects, or press WAZZZUP!</p>
        </div>
        <figure>
          <img src="controller.png" alt="The Airbender controller: camera status, webcam picker, Preview, Pause, Restart, Troubleshoot and Quit buttons, then the arrow settings" width="440" height="900" />
          <figcaption>The controller. Every change shows up live on the camera.</figcaption>
        </figure>
      </section>

      <section class="steps">
        <h2>Three steps</h2>
        <ol>
          <li><b>Install.</b> Run <code>Airbender-Setup-{{ version }}.exe</code>. Windows asks for permission once, because the installer adds the <b>Airbender</b> camera.</li>
          <li><b>Open Airbender.</b> Use the desktop shortcut. The controller opens and the arrow is on. A blue arrow icon in the system tray means it's running.</li>
          <li><b>Pick the camera.</b> In Zoom, go to <i>Settings → Video → Camera</i>. In Google Meet, go to <i>Settings → Video</i>. Choose <b>Airbender</b>.</li>
        </ol>
      </section>

      <section id="help" class="help">
        <h2>Help</h2>
        <details open>
          <summary>Windows says “Windows protected your PC”</summary>
          <p>The installer isn't code-signed yet, so SmartScreen warns about it. Click <b>More info</b>, then <b>Run anyway</b>.</p>
        </details>
        <details>
          <summary>The webcam is busy, black or frozen</summary>
          <p>In the controller, click <b>Troubleshoot</b>. It lists the apps Windows says are using a camera right now, and you can close them there. If an app crashed and left the webcam stuck, click <b>Reset camera service</b>. Also make sure your real webcam is chosen under <b>Webcam</b>, not a virtual one.</p>
        </details>
        <details>
          <summary>Where are the controller and the preview?</summary>
          <p>Use the Start menu: <b>Airbender Controller</b> opens the settings. <b>Airbender Preview</b> shows exactly what your video app receives. You can also right-click the tray icon. If you quit Airbender with the controller still open, click <b>Start Airbender</b> in the controller.</p>
        </details>
        <details>
          <summary>Which apps can use the Airbender camera?</summary>
          <p>Any app that lists regular Windows (DirectShow) cameras. Tested in Zoom. Chrome and Edge list it too, so browser calls such as Google Meet can use it. Some Microsoft Store apps, such as the new Microsoft Teams, may list only hardware cameras.</p>
        </details>
        <details>
          <summary>Does it send my video anywhere?</summary>
          <p>No. Everything runs on your PC. The face tracking runs locally inside a hidden Microsoft Edge window, and nothing is uploaded.</p>
        </details>
        <details>
          <summary>Uninstall</summary>
          <p>Go to <i>Settings → Apps → Installed apps → Airbender → Uninstall</i>. This also removes the Airbender camera.</p>
        </details>
      </section>
    </main>

    <footer>
      <p>Airbender {{ version }} uses MediaPipe Face Landmarker (Apache 2.0), three.js (MIT) and the Unity Capture camera filter by Bernhard Schelling (MIT).</p>
    </footer>
  `,
  styles: [`
    :host { display: block; min-height: 100dvh; padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
    header { display: flex; align-items: center; gap: 10px; max-width: 1100px; margin: 0 auto; padding: 18px 24px; font-weight: 700; font-size: 20px; color: #8fd0ff; }
    header .gh { margin-left: auto; font-size: 15px; font-weight: 500; }
    main { max-width: 1100px; margin: 0 auto; padding: 0 24px; }
    .hero { display: grid; grid-template-columns: 1.3fr 1fr; gap: 40px; align-items: center; padding: 24px 0 48px; }
    h1 { font-size: clamp(30px, 4.6vw, 52px); line-height: 1.1; margin: 0 0 18px; color: #fff; letter-spacing: -0.01em; }
    .lead { font-size: 18px; color: #c4d2e4; margin: 0 0 26px; }
    .download { display: inline-flex; flex-direction: column; gap: 2px; padding: 16px 26px; border-radius: 14px; background: #58b7ff; color: #06223a; text-decoration: none; box-shadow: 0 0 30px #58b7ff55; }
    .download b { font-size: 20px; }
    .download small { font-size: 13px; color: #0b3352; }
    .download:hover { background: #7cc6ff; }
    .alt { margin: 12px 0 0; font-size: 14px; color: #9fb7cc; }
    .alt a { color: #8fd0ff; }
    .fine { color: #9aa9bd; font-size: 14px; margin-top: 18px; }
    figure { margin: 0; text-align: center; }
    figure img { width: 100%; max-width: 330px; height: auto; border-radius: 14px; border: 1px solid #263243; box-shadow: 0 20px 60px #0008; }
    figcaption { font-size: 13px; color: #8d9bb0; margin-top: 8px; }
    h2 { color: #fff; font-size: 26px; margin: 0 0 14px; }
    .steps, .help { padding: 32px 0; border-top: 1px solid #1f2a38; }
    ol { padding-left: 22px; display: grid; gap: 12px; margin: 0; }
    code { background: #1b2430; padding: 1px 6px; border-radius: 6px; font-size: 14px; }
    details { background: #141c27; border: 1px solid #1f2a38; border-radius: 10px; padding: 12px 16px; margin-bottom: 10px; }
    summary { cursor: pointer; font-weight: 600; color: #e8f1fb; }
    details p { margin: 10px 0 0; color: #c4d2e4; }
    footer { max-width: 1100px; margin: 0 auto; padding: 24px; color: #7d8a9d; font-size: 13px; border-top: 1px solid #1f2a38; }
    @media (max-width: 760px) {
      .hero { grid-template-columns: 1fr; gap: 28px; }
      .download { width: 100%; text-align: center; }
    }
  `],
})
export class App {
  readonly version = VERSION;
  readonly file = `downloads/Airbender-Setup-${VERSION}.exe`;
  readonly zipFile = `downloads/Airbender-Setup-${VERSION}.zip`;
}
