// Airbender Arrow controller — v1.10.0 — 2026-12-08
// Sliders for the arrow's position, size and look. Every change is sent to the local server,
// which pushes it live to every arrow window (OBS browser source and the standalone app).
import { Component, OnDestroy, computed, signal } from '@angular/core';

type Settings = {
  lift: number; shift: number; tilt: number; width: number; head: number; headLength: number; tail: number;
  opacity: number; glow: number; smooth: number; color: string; outline: boolean; mirror: boolean;
  face3d: boolean; anime: boolean; animeSize: number; animeLine: number; animeHair: 'spiky' | 'short' | 'bald'; hairColor: string; eyeColor: string; eyeAuto: boolean;
  model2d: Maker; model3d: Maker; fxGlow: boolean; fxWind: boolean; fxBlast: boolean; wazzupAt: number;
  bald: boolean; arrow: boolean; skinPick: boolean; skinColor: string; domeSize: number; baldFill: number; skinBrightness: number; skinWarmth: number; shine: number;
  caption: boolean; captionText: string; captionX: number; captionY: number; captionSize: number; captionColor: string;
};
type Maker = 'ours' | 'fable' | 'codex' | 'grok';
type NumKey = { [K in keyof Settings]: Settings[K] extends number ? K : never }[keyof Settings];
type Slider = { key: NumKey; label: string; step: number; fmt: (v: number) => string; hint?: string };

const TABS = ['Position', 'Size', 'Look', 'Bald', 'Face', 'Caption', 'More'] as const;
type Tab = (typeof TABS)[number];

const pct = (v: number) => `${Math.round(v * 100)}%`;
const signed = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}`;

@Component({
  selector: 'app-root',
  template: `
    <header>
      <h1>Airbender Arrow</h1>
      <span class="live" [class.on]="viewers() > 0" [class.err]="error()">
        {{ error() ? 'Server not running' : viewers() > 0 ? 'Live in ' + viewers() + (viewers() === 1 ? ' window' : ' windows') : 'No arrow window open' }}
      </span>
    </header>

    @if (app(); as a) {
      <section class="appbar" aria-label="Airbender camera">
        @if (a.pageError) { <p class="vcam bad">{{ a.pageError }}</p> }
        <p class="vcam" [class.bad]="!a.vcam.ok">{{ a.vcam.ok ? 'Camera on. In Zoom, Teams or Meet, pick the camera named “' + a.vcam.name + '”.' : a.vcam.error }}</p>
        <label class="webcam"><span>Webcam</span>
          <select [value]="a.camera" (change)="setCamera($any($event.target).value)">
            <option value="">Automatic (first webcam)</option>
            @for (c of a.cameras; track c) { <option [value]="c" [selected]="c === a.camera">{{ c }}</option> }
          </select>
        </label>
        <div class="appbtns">
          <button class="small" (click)="appPost('/api/open-preview')" title="See what Zoom sees">Preview</button>
          <button class="small" [class.sel]="a.paused" (click)="appSet({ paused: !a.paused })" [title]="a.paused ? 'Turn the webcam back on' : 'Free the webcam; the Airbender camera shows a paused card'">{{ a.paused ? 'Resume' : 'Pause' }}</button>
          <button class="small" (click)="appSet({ restart: true })" title="Restart the webcam and effects">Restart</button>
          <button class="small" (click)="restartServer()" title="Stop and start the whole Airbender app (server, effects and camera)">Restart server</button>
          <button class="small" [class.sel]="!!a.pageError" (click)="openDoctor()" title="Webcam busy or black? Find and close what is using it">Troubleshoot</button>
          <button class="small quit" (click)="quitApp()" title="Stop Airbender and its camera">Quit</button>
        </div>
      </section>
    } @else if (wasApp() && error()) {
      <section class="appbar" aria-label="Airbender camera">
        <p class="vcam bad">Airbender is not running.</p>
        <div class="appbtns"><a class="small" href="airbender://start">Start Airbender</a></div>
      </section>
    }
    @if (!s()) {
      <p class="loading">{{ error() ? 'Could not reach the arrow server at 127.0.0.1:10877. Start it with start-server.vbs.' : 'Loading…' }}</p>
    } @else {
      <div class="scenes" role="radiogroup" aria-label="Scene">
        @for (sc of scenes; track sc.id) {
          <button role="radio" [attr.aria-checked]="scene() === sc.id" [class.sel]="scene() === sc.id" (click)="setScene(sc.id)">{{ sc.label }}</button>
        }
      </div>
      @if (scene() === 'anime' || scene() === 'face3d') {
        <div class="makers" role="radiogroup" aria-label="Made by">
          <span>Made by</span>
          @for (m of makers; track m.id) {
            <button role="radio" [attr.aria-checked]="maker() === m.id" [class.sel]="maker() === m.id" [disabled]="!ready()[(scene() === 'anime' ? '2d-' : '3d-') + m.id]"
                    [title]="ready()[(scene() === 'anime' ? '2d-' : '3d-') + m.id] ? 'Made by ' + m.label : m.label + ' has not finished this one yet'"
                    (click)="setMaker(m.id)">{{ m.label }}</button>
          }
        </div>
      }
      <div class="effects" aria-label="Effects">
        <button [class.sel]="s()!.fxGlow" [attr.aria-pressed]="s()!.fxGlow" (click)="set('fxGlow', !s()!.fxGlow)" title="Eyes and arrow light up">Avatar glow</button>
        <button [class.sel]="s()!.fxWind" [attr.aria-pressed]="s()!.fxWind" (click)="set('fxWind', !s()!.fxWind)" title="Air swirls around you">Wind</button>
        <button [class.sel]="s()!.fxBlast" [attr.aria-pressed]="s()!.fxBlast" (click)="set('fxBlast', !s()!.fxBlast)" title="Open your mouth wide: rings of air burst out">Air blast</button>
        <button class="wazzup" (click)="set('wazzupAt', now())" title="Mouth open, tongue out, comic bubble: WAZZZUP!">WAZZZUP!</button>
      </div>
      <nav>
        @for (t of tabs; track t) {
          <button [class.sel]="tab() === t" (click)="tab.set(t)">{{ t }}</button>
        }
      </nav>

      <main>
        @if (tab() === 'Position') {
          <label class="row toggle big"><span class="name">Show the arrow</span>
            <input type="checkbox" [checked]="s()!.arrow" (change)="set('arrow', $any($event.target).checked)" /></label>
        }
        @if (tab() === 'Caption') {
          <label class="row toggle big"><span class="name">Show a line of text on the video</span>
            <input type="checkbox" [checked]="s()!.caption" (change)="set('caption', $any($event.target).checked)" /></label>
          <label class="row captext"><span class="name">Text</span>
            <input type="text" maxlength="200" [value]="s()!.captionText" (input)="set('captionText', $any($event.target).value)" /></label>
          <div class="row colors"><span class="name">Text colour</span>
            @for (c of captionSwatches; track c) { <button class="swatch" [style.background]="c" [class.sel]="s()!.captionColor === c" (click)="set('captionColor', c)"></button> }
            <input type="color" [value]="s()!.captionColor" (input)="set('captionColor', $any($event.target).value)" title="Any colour" />
          </div>
        }
        @for (sl of groups[tab()]; track sl.key) {
          <label class="row" (dblclick)="set(sl.key, defaults()![sl.key])" title="Double-click to reset">
            <span class="name">{{ sl.label }}</span>
            <span class="val">{{ sl.fmt(s()![sl.key]) }}</span>
            <button class="nudge" (click)="nudge(sl, -1); $event.preventDefault()" aria-label="less">−</button>
            <input type="range" [min]="ranges()![sl.key][1]" [max]="ranges()![sl.key][2]" [step]="sl.step"
                   [value]="s()![sl.key]" (input)="set(sl.key, +$any($event.target).value)" />
            <button class="nudge" (click)="nudge(sl, 1); $event.preventDefault()" aria-label="more">+</button>
            @if (sl.hint) { <small>{{ sl.hint }}</small> }
          </label>
        }

        @if (tab() === 'Look') {
          <div class="row colors">
            <span class="name">Colour</span>
            @for (c of swatches; track c.hex) {
              <button class="swatch" [style.background]="c.hex" [class.sel]="s()!.color === c.hex" [title]="c.name" (click)="set('color', c.hex)"></button>
            }
            <input type="color" [value]="s()!.color" (input)="set('color', $any($event.target).value)" title="Any colour" />
          </div>
          <label class="row toggle"><span class="name">Dark edge line</span>
            <input type="checkbox" [checked]="s()!.outline" (change)="set('outline', $any($event.target).checked)" /></label>
        }
        @if (tab() === 'Bald') {
          <div class="row skin">
            <span class="name">Skin colour</span>
            <span class="chip" [style.background]="s()!.skinPick ? s()!.skinColor : null">{{ s()!.skinPick ? '' : 'auto' }}</span>
            <button class="small" [class.sel]="!s()!.skinPick" (click)="set('skinPick', false)" title="The most common colour on your face (eyes, brows and lips left out)">Auto: most common face colour</button>
            <button class="small" (click)="openPicker()">Pick from picture</button>
          </div>
        }
        @if (tab() === 'Face') {
          <div class="row skin"><span class="name">Hair</span>
            @for (h of hairStyles; track h.id) {
              <button class="small" [class.sel]="s()!.animeHair === h.id" (click)="set('animeHair', h.id)">{{ h.label }}</button>
            }
          </div>
          <div class="row colors"><span class="name">Hair colour</span>
            @for (c of hairSwatches; track c) { <button class="swatch" [style.background]="c" [class.sel]="s()!.hairColor === c" (click)="set('hairColor', c)"></button> }
            <input type="color" [value]="s()!.hairColor" (input)="set('hairColor', $any($event.target).value)" title="Any colour" />
          </div>
          <div class="row colors"><span class="name">Eye colour</span>
            <button class="small" [class.sel]="s()!.eyeAuto" (click)="set('eyeAuto', true)">Match mine</button>
            <input type="color" [value]="s()!.eyeColor" (input)="set('eyeColor', $any($event.target).value); set('eyeAuto', false)" title="Pick eye colour" />
          </div>
        }
        @if (tab() === 'More') {
          @if (!app()) { <div class="row skin"><span class="name">Pose test (about 2 min)</span>
            <button class="small" (click)="recordPoses()">Start</button>
          </div> }
          @if (poseMsg()) { <small class="posemsg">{{ poseMsg() }}</small> }
          <label class="row toggle"><span class="name">Mirror picture</span>
            <input type="checkbox" [checked]="s()!.mirror" (change)="set('mirror', $any($event.target).checked)" /></label>
        }
      </main>

      @if (pose()) {
        <div class="picker posebox">
          <p class="step">Pose {{ pose()!.step }} of {{ pose()!.total }}</p>
          <p class="say">{{ pose()!.text }}</p>
          <p class="count">{{ pose()!.left > 0 ? pose()!.left : 'Hold still…' }}</p>
          <button (click)="stopPoses()">Stop</button>
        </div>
      }
      @if (doctor(); as d) {
        <div class="picker doctor">
          <h2>Troubleshoot the webcam</h2>
          @if (d.loading) { <p>Loading…</p> } @else {
            @if (d.pageError) { <p class="bad">{{ d.pageError }}</p> }
            <h3>Apps using a camera right now</h3>
            @for (u of d.users; track u.path) {
              <div class="user">
                <span><b>{{ u.name }}</b>
                  <small>{{ u.running === 0 ? 'Not running any more, but Windows still thinks it has the camera. Use “Reset camera service” below.' : u.running < 0 ? 'Store app. Close it yourself.' : u.browser ? 'A browser tab may be using the webcam. Closing ends every window of this browser' + (u.name === 'Microsoft Edge' ? ', and Airbender restarts its own.' : '.') : '' }}</small></span>
                @if (u.canClose) { <button class="small" (click)="closeApp(u.path)">Close</button> }
              </div>
            } @empty { <p>Windows lists no app using a camera.</p> }
            <h3>Still stuck?</h3>
            <div class="fix"><span>Restart the Windows camera service. Fixes a webcam left “busy” by an app that crashed. Windows asks for permission.</span>
              <button class="small" (click)="resetService()">Reset camera service</button></div>
            <div class="fix"><span>Check that Windows lets desktop apps use the camera.</span>
              <button class="small" (click)="appPost('/api/open-privacy')">Camera privacy settings</button></div>
            <div class="fix"><span>Unplug the webcam, wait 5 seconds, plug it back in, then press Restart.</span>
              <button class="small" (click)="appSet({ restart: true })">Restart</button></div>
            @if (d.msg) { <p class="ok">{{ d.msg }}</p> }
          }
          <button (click)="doctor.set(null)">Close</button>
        </div>
      }
      @if (picker() !== 'closed') {
        <div class="picker">
          <p>{{ picker() === 'waiting' ? 'Getting a picture from the camera…' : picker() === 'failed' ? 'No picture came back. Is the OBS or standalone camera running?' : 'Click on your forehead (or any skin) to use that colour.' }}</p>
          @if (picker() === 'ready') {
            <img #snap [src]="snapUrl()" (click)="pick($event, snap)" crossorigin="anonymous" alt="Camera picture" />
          }
          <button (click)="picker.set('closed')">Cancel</button>
        </div>
      }

      <footer>
        <button (click)="resetTab()">Reset {{ tab() }}</button>
        <button (click)="resetAll()">Reset all</button>
      </footer>
    }
  `,
  styles: [`
    :host { display: flex; flex-direction: column; height: 100dvh; padding: max(12px, env(safe-area-inset-top)) 16px max(12px, env(safe-area-inset-bottom)); box-sizing: border-box; gap: 12px; }
    header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    h1 { font-size: 18px; margin: 0; color: #8fd0ff; letter-spacing: .02em; }
    .live { font-size: 12px; padding: 4px 10px; border-radius: 99px; background: #2a2f38; color: #aab; }
    .live.on { background: #12324a; color: #8fd0ff; }
    .live.err { background: #4a1d1d; color: #ffb3b3; }
    .loading { margin: auto; color: #aab; text-align: center; }
    .scenes { display: flex; gap: 6px; }
    .scenes button { flex: 1; padding: 10px 0; border-radius: 10px; border: 1px solid #3a4150; background: #1b1f26; color: #dde; font: inherit; font-weight: 600; cursor: pointer; }
    .scenes button.sel { background: #58b7ff; border-color: #58b7ff; color: #0b1a2a; }
    .makers, .effects { display: flex; gap: 6px; align-items: center; margin-top: 6px; }
    .makers span { font-size: 12px; color: #9aa3b2; width: 56px; }
    .makers button, .effects button { flex: 1; padding: 7px 0; border-radius: 8px; border: 1px solid #3a4150; background: #1b1f26; color: #dde; font: inherit; font-size: 13px; cursor: pointer; }
    .makers button.sel { background: #2d6ea3; border-color: #58b7ff; color: #fff; }
    .makers button:disabled { opacity: 0.35; cursor: default; }
    .effects button.wazzup { background: #fff; color: #000; border: 3px solid #000; font-weight: 900; letter-spacing: 0.5px; }
    .effects button.sel { background: #d9f3ff; border-color: #fff; color: #0b1a2a; box-shadow: 0 0 10px #7fd6ff; }
    nav { display: flex; background: #1b1f26; border-radius: 10px; padding: 3px; }
    nav button { flex: 1; padding: 7px 0; font-size: 13px !important; border: 0; border-radius: 8px; background: none; color: #aab; font: inherit; font-size: 14px; cursor: pointer; }
    nav button.sel { background: #2f8fff; color: #fff; }
    main { flex: 1; display: flex; flex-direction: column; gap: 14px; min-height: 0; }
    .row { display: grid; grid-template-columns: 28px 1fr 28px; grid-template-areas: "name name val" "minus range plus" "hint hint hint"; align-items: center; gap: 4px 8px; }
    .row .name { grid-area: name; font-size: 14px; color: #dde; }
    .row .val { grid-area: val; font-size: 13px; color: #8fd0ff; text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .row input[type=range] { grid-area: range; width: 100%; accent-color: #58b7ff; }
    .row small { grid-area: hint; color: #889; font-size: 12px; }
    .nudge { width: 28px; height: 28px; border-radius: 50%; border: 1px solid #3a4150; background: #1b1f26; color: #dde; font-size: 16px; line-height: 1; cursor: pointer; }
    .nudge:first-of-type { grid-area: minus; }
    .nudge:last-of-type { grid-area: plus; }
    .toggle, .colors { display: flex; align-items: center; gap: 10px; }
    .toggle .name, .colors .name { flex: 1; }
    .toggle input { width: 20px; height: 20px; accent-color: #58b7ff; }
    .toggle.big { order: -1; padding: 10px 12px; background: #1b1f26; border-radius: 10px; }
    .toggle.big .name { font-weight: 600; }
    .captext { display: flex; align-items: center; gap: 10px; }
    .captext input { flex: 1; min-width: 0; padding: 6px 8px; background: #11141a; color: inherit; border: 1px solid #2c323c; border-radius: 6px; font: inherit; }
    .swatch { width: 28px; height: 28px; border-radius: 50%; border: 2px solid #3a4150; cursor: pointer; }
    .swatch.sel { border-color: #fff; }
    input[type=color] { width: 36px; height: 30px; border: 0; background: none; padding: 0; cursor: pointer; }
    .skin { display: flex; align-items: center; gap: 8px; }
    .skin .name { flex: 1; }
    .chip { width: 44px; height: 26px; border-radius: 6px; border: 1px solid #3a4150; font-size: 11px; color: #889; display: grid; place-items: center; }
    .small { padding: 6px 8px; border-radius: 8px; border: 1px solid #3a4150; background: #1b1f26; color: #dde; font: inherit; font-size: 12px; cursor: pointer; }
    .small.sel { border-color: #58b7ff; color: #8fd0ff; }
    .picker { position: fixed; inset: 0; background: #12151b; display: flex; flex-direction: column; gap: 10px; padding: 16px; z-index: 5; }
    .picker p { margin: 0; color: #dde; }
    .picker img { flex: 1; min-height: 0; width: 100%; object-fit: contain; cursor: crosshair; border-radius: 8px; }
    .picker button { padding: 10px; border-radius: 10px; border: 1px solid #3a4150; background: #1b1f26; color: #dde; font: inherit; cursor: pointer; }
    .posemsg { color: #8fd0ff; font-size: 13px; }
    .doctor { overflow: auto; }
    .doctor h2 { margin: 0; font-size: 18px; color: #8fd0ff; }
    .doctor h3 { margin: 6px 0 0; font-size: 14px; color: #9aa3b2; }
    .doctor .user, .doctor .fix { display: flex; gap: 10px; align-items: center; justify-content: space-between; padding: 8px 10px; background: #1b1f26; border-radius: 8px; font-size: 13px; color: #dde; }
    .doctor .user small { display: block; color: #9aa3b2; }
    .doctor .bad { color: #ffb3b3; }
    .doctor .ok { color: #9be39b; }
    .posebox { justify-content: center; text-align: center; }
    .posebox .step { color: #889; }
    .posebox .say { font-size: 26px; line-height: 1.3; font-weight: 600; color: #fff; }
    .posebox .count { font-size: 64px; font-weight: 700; color: #58b7ff; margin: 10px 0; }
    .appbar { display: grid; grid-template-columns: 1fr auto; gap: 8px; align-items: center; padding: 10px 12px; background: #12324a; border-radius: 10px; }
    .appbar .vcam { grid-column: 1 / -1; margin: 0; font-size: 13px; color: #cfe9ff; }
    .appbar .vcam.bad { color: #ffb3b3; }
    .webcam { grid-column: 1 / -1; display: flex; gap: 8px; align-items: center; font-size: 13px; color: #9aa3b2; min-width: 0; }
    .webcam select { flex: 1; min-width: 0; padding: 6px; border-radius: 8px; border: 1px solid #3a4150; background: #1b1f26; color: #dde; font: inherit; }
    .quit { border-color: #6a3a3a !important; }
    .appbtns { grid-column: 1 / -1; display: flex; gap: 6px; }
    .appbtns > * { flex: 1; text-align: center; text-decoration: none; }
    footer { display: flex; gap: 10px; }
    footer button { flex: 1; padding: 10px; border-radius: 10px; border: 1px solid #3a4150; background: #1b1f26; color: #dde; font: inherit; cursor: pointer; }
    footer button:hover, .nudge:hover { border-color: #58b7ff; }
  `],
})
export class App implements OnDestroy {
  readonly tabs = TABS;
  readonly tab = signal<Tab>('Position');
  readonly s = signal<Settings | null>(null);
  readonly defaults = signal<Settings | null>(null);
  readonly ranges = signal<Record<NumKey, [number, number, number]> | null>(null);
  readonly viewers = signal(0);
  readonly error = signal(false);

  readonly groups: Record<Tab, Slider[]> = {
    Position: [
      { key: 'lift', label: 'Up / down', step: 0.01, fmt: signed, hint: 'Moves the arrow tip up or down the forehead' },
      { key: 'shift', label: 'Left / right', step: 0.005, fmt: signed },
      { key: 'tilt', label: 'Tilt', step: 1, fmt: (v) => `${v > 0 ? '+' : ''}${v}°` },
    ],
    Size: [
      { key: 'width', label: 'Shaft width', step: 0.01, fmt: pct },
      { key: 'head', label: 'Arrowhead width', step: 0.01, fmt: pct },
      { key: 'headLength', label: 'Arrowhead length', step: 0.01, fmt: pct },
      { key: 'tail', label: 'Length over the head', step: 0.01, fmt: pct },
    ],
    Look: [
      { key: 'opacity', label: 'Opacity', step: 0.01, fmt: pct },
      { key: 'glow', label: 'Glow', step: 0.05, fmt: pct },
    ],
    Bald: [
      { key: 'skinBrightness', label: 'Skin lighter / darker', step: 0.01, fmt: signed, hint: 'Skin colour is the most common colour on your face; nudge it here' },
      { key: 'skinWarmth', label: 'Skin cooler / warmer', step: 0.01, fmt: signed },
      { key: 'shine', label: 'Shine', step: 0.01, fmt: pct },
      { key: 'domeSize', label: 'Head size', step: 0.01, fmt: pct },
      { key: 'baldFill', label: 'Hide stray hair at the edges', step: 0.01, fmt: pct },
    ],
    Face: [
      { key: 'animeSize', label: 'Head size', step: 0.01, fmt: pct },
      { key: 'animeLine', label: 'Outline thickness', step: 0.01, fmt: pct },
    ],
    Caption: [
      { key: 'captionX', label: 'Left / right', step: 0.005, fmt: pct },
      { key: 'captionY', label: 'Up / down', step: 0.005, fmt: pct, hint: '0% = top of the picture, 100% = bottom' },
      { key: 'captionSize', label: 'Font size', step: 0.05, fmt: pct },
    ],
    More: [
      { key: 'smooth', label: 'Steadiness', step: 0.05, fmt: pct, hint: 'Higher = less jitter, but the arrow lags a little behind fast moves' },
    ],
  };
  readonly swatches = [
    { name: 'Airbender blue', hex: '#58b7ff' },
    { name: 'Deep blue', hex: '#2f7fff' },
    { name: 'Sky', hex: '#8fd8ff' },
    { name: 'Teal', hex: '#2fd0c8' },
  ];

  readonly scenes = [{ id: 'arrow', label: 'Arrow' }, { id: 'bald', label: 'Bald' }, { id: 'anime', label: '2D face' }, { id: 'face3d', label: '3D face' }] as const;
  readonly hairStyles = [{ id: 'spiky', label: 'Spiky' }, { id: 'short', label: 'Short' }, { id: 'bald', label: 'Bald + arrow' }] as const;
  readonly captionSwatches = ['#ffffff', '#ffe14d', '#58b7ff', '#111111'];
  readonly hairSwatches = ['#3b2a26', '#111111', '#e8c15a', '#c0392b', '#3a6fd8', '#ffffff'];
  readonly scene = computed(() => { const s = this.s(); return !s ? null : s.face3d ? 'face3d' : s.anime ? 'anime' : s.bald ? 'bald' : 'arrow'; });
  readonly makers = [{ id: 'ours', label: 'Claude' }, { id: 'fable', label: 'Fable' }, { id: 'codex', label: 'Codex' }, { id: 'grok', label: 'Grok' }] as const;
  readonly maker = computed(() => { const s = this.s(); return !s ? null : this.scene() === 'anime' ? s.model2d || 'ours' : s.model3d || 'ours'; });
  now() { return Date.now(); }
  setMaker(id: Maker) { this.set(this.scene() === 'anime' ? 'model2d' : 'model3d', id); }
  // which AI-made versions exist yet (each AI writes models2d/<name>.js and models/<name>.js)
  readonly ready = signal<Record<string, boolean>>({ '2d-ours': true, '3d-ours': true });
  async checkMakers() {
    const out: Record<string, boolean> = { '2d-ours': true, '3d-ours': true };
    await Promise.all(['fable', 'codex', 'grok'].flatMap((m) => [['2d', 'models2d'], ['3d', 'models']].map(async ([k, dir]) => {
      try { out[k + '-' + m] = (await fetch(`/${dir}/${m}.js`, { method: 'HEAD', cache: 'no-store' })).ok; } catch { out[k + '-' + m] = false; }
    })));
    this.ready.set(out);
  }
  setScene(id: 'arrow' | 'bald' | 'anime' | 'face3d') {
    this.set('anime', id === 'anime');
    this.set('face3d', id === 'face3d');
    this.set('bald', id === 'bald');
    if (id === 'arrow' || id === 'bald') this.set('arrow', true);
    this.tab.set(id === 'anime' || id === 'face3d' ? 'Face' : id === 'bald' ? 'Bald' : 'Position');
  }
  readonly app = signal<{ camera: string; cameras: string[]; paused: boolean; pageError: string; vcam: { ok: boolean; name: string; error: string } } | null>(null);
  readonly wasApp = signal(false); // this controller belongs to the installed app: offer "Start Airbender" when it stops
  readonly doctor = signal<{ loading: boolean; users: { name: string; path: string; running: number; browser: boolean; canClose: boolean }[]; pageError: string; msg: string } | null>(null);
  async openDoctor(msg = '') {
    this.doctor.set({ loading: true, users: [], pageError: '', msg });
    try { const d = await (await fetch('/api/troubleshoot', { cache: 'no-store' })).json(); this.doctor.set({ loading: false, users: d.users, pageError: d.pageError, msg }); }
    catch { this.doctor.set({ loading: false, users: [], pageError: 'Airbender is not running.', msg }); }
  }
  async closeApp(path: string) {
    const r = await fetch('/api/close-app', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path }) }).then((x) => x.json()).catch(() => ({ closed: 0 }));
    setTimeout(() => this.openDoctor(r.closed ? 'Closed. Airbender is restarting the webcam.' : 'Could not close it. Close it yourself, then press Restart.'), 1500);
  }
  async resetService() {
    const r = await fetch('/api/reset-camera-service', { method: 'POST' }).then((x) => x.json()).catch(() => ({ started: false }));
    this.doctor.update((d) => d && { ...d, msg: r.started ? 'Resetting the camera service… Airbender restarts the webcam in a few seconds.' : 'The reset was cancelled.' });
    if (r.started) setTimeout(() => this.openDoctor('Camera service reset. If the webcam is still busy, unplug it and plug it back in.'), 10000);
  }
  appPost(path: string) { fetch(path, { method: 'POST' }).catch(() => this.error.set(true)); }
  appSet(body: { paused?: boolean; restart?: boolean }) { fetch('/api/app', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => this.error.set(true)); }
  setCamera(camera: string) { fetch('/api/app', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ camera }) }); }
  // restart the whole app: the old process starts a new one and exits; the page reconnects by itself
  restartServer() { fetch('/api/restart-app', { method: 'POST' }).catch(() => {}); this.app.set(null); }
  quitApp() { fetch('/api/quit', { method: 'POST' }).catch(() => {}); this.app.set(null); this.error.set(true); }
  readonly poseMsg = signal('');
  readonly pose = signal<{ step: number; total: number; text: string; left: number } | null>(null);
  recordPoses() {
    this.poseMsg.set('Get ready…');
    fetch('/api/poses', { method: 'POST' }).catch(() => this.poseMsg.set('Could not start the pose test.'));
  }
  stopPoses() { fetch('/api/poses?stop=1', { method: 'POST' }); this.pose.set(null); }
  readonly picker = signal<'closed' | 'waiting' | 'ready' | 'failed'>('closed');
  readonly snapUrl = signal('');
  private pickTimer?: ReturnType<typeof setTimeout>;

  private es?: EventSource;
  private pending: Partial<Settings> = {};
  private sendQueued = false;
  private lastLocal = 0;

  constructor() {
    fetch('/api/settings', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => { this.defaults.set(d.defaults); this.ranges.set(d.ranges); this.s.set(d.settings); this.listen(); this.checkMakers(); })
      .catch(() => this.error.set(true));
  }

  private listen() {
    this.es = new EventSource('/api/events?role=controller');
    // ignore the server's echo while the user is adjusting, or late echoes snap the slider back
    this.es.addEventListener('settings', (e) => { if (!this.sendQueued && Date.now() - this.lastLocal > 1500) this.s.set(JSON.parse((e as MessageEvent).data)); });
    this.es.addEventListener('snapshot', (e) => {
      if (this.picker() !== 'waiting') return;
      clearTimeout(this.pickTimer);
      this.snapUrl.set('/api/snapshot?at=' + JSON.parse((e as MessageEvent).data).at);
      this.picker.set('ready');
    });
    this.es.addEventListener('poses', (e) => {
      const d = JSON.parse((e as MessageEvent).data);
      if (d.starting) this.poseMsg.set('Starting…');
      else if (d.stopped) { this.pose.set(null); this.poseMsg.set('Pose test stopped.'); }
      else if (d.done) { this.pose.set(null); this.poseMsg.set(d.n ? `Done: ${d.n} pictures saved. Tell Claude they're ready.` : 'No pictures came back. Is the camera app running?'); }
      else this.pose.set(d);
    });
    this.es.addEventListener('reload', () => location.reload()); // new version of the controller
    this.es.addEventListener('app', (e) => { this.app.set(JSON.parse((e as MessageEvent).data)); this.wasApp.set(true); }); // installed Airbender app only
    this.es.addEventListener('clients', (e) => this.viewers.set(JSON.parse((e as MessageEvent).data).viewers));
    this.es.onerror = () => { this.error.set(true); this.app.set(null); };
    this.es.onopen = () => this.error.set(false);
  }

  set<K extends keyof Settings>(key: K, value: Settings[K]) {
    this.lastLocal = Date.now();
    this.s.update((s) => (s ? { ...s, [key]: value } : s));
    this.pending[key] = value;
    if (this.sendQueued) return;
    this.sendQueued = true;
    requestAnimationFrame(() => this.flush()); // at most one request per frame while dragging
  }

  private async flush() {
    const body = this.pending; this.pending = {};
    try { await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
    catch { this.error.set(true); }
    this.sendQueued = false;
    if (Object.keys(this.pending).length) { this.sendQueued = true; requestAnimationFrame(() => this.flush()); }
  }

  openPicker() {
    this.picker.set('waiting');
    fetch('/api/snapshot?request=1', { method: 'POST' }).catch(() => this.picker.set('failed'));
    this.pickTimer = setTimeout(() => this.picker() === 'waiting' && this.picker.set('failed'), 5000);
  }

  // average a small square around the clicked point of the full-size picture
  pick(ev: MouseEvent, img: HTMLImageElement) {
    const r = img.getBoundingClientRect();
    const scale = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight);
    const ox = (r.width - img.naturalWidth * scale) / 2, oy = (r.height - img.naturalHeight * scale) / 2;
    const x = Math.round((ev.clientX - r.left - ox) / scale), y = Math.round((ev.clientY - r.top - oy) / scale);
    if (x < 0 || y < 0 || x >= img.naturalWidth || y >= img.naturalHeight) return;
    const c = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight });
    const g = c.getContext('2d')!; g.drawImage(img, 0, 0);
    const k = 4, d = g.getImageData(Math.max(0, x - k), Math.max(0, y - k), 2 * k + 1, 2 * k + 1).data;
    let R = 0, G = 0, B = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { R += d[i]; G += d[i + 1]; B += d[i + 2]; n++; }
    const hex = '#' + [R, G, B].map((v) => Math.round(v / n).toString(16).padStart(2, '0')).join('');
    this.set('skinColor', hex); this.set('skinPick', true);
    this.picker.set('closed');
  }

  nudge(sl: Slider, dir: number) {
    const [, lo, hi] = this.ranges()![sl.key];
    const v = Math.min(hi, Math.max(lo, +(this.s()![sl.key] + dir * sl.step * 2).toFixed(4)));
    this.set(sl.key, v);
  }

  resetTab() {
    const d = this.defaults()!;
    for (const sl of this.groups[this.tab()]) this.set(sl.key, d[sl.key]);
    if (this.tab() === 'Look') { this.set('color', d.color); this.set('outline', d.outline); }
    if (this.tab() === 'More') this.set('mirror', d.mirror);
    if (this.tab() === 'Face') { this.set('animeHair', d.animeHair); this.set('hairColor', d.hairColor); this.set('eyeAuto', d.eyeAuto); }
    if (this.tab() === 'Bald') { this.set('bald', d.bald); this.set('skinPick', d.skinPick); }
    if (this.tab() === 'Position') this.set('arrow', d.arrow);
  }

  async resetAll() {
    const r = await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"reset":true}' });
    this.s.set((await r.json()).settings);
  }

  ngOnDestroy() { this.es?.close(); }
}
