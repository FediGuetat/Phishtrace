import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { CopyShader } from "three/addons/shaders/CopyShader.js";
import { hash, type Result, type Trace } from "../analysis";
import type { Level } from "../api";
import { QUIZ_STEP, SPLIT_STEP } from "../tour";
import { HOME, makePoses, mix, poseAt } from "./flight";
import { MAX_MARKS, dotFragment, simpleVertex, storyVertex } from "./shaders";
import {
  FLAP_OPEN,
  LIFT,
  makeDots,
  makeFingerprint,
  makePrint,
  makeRandom,
  type Point,
  type Print,
  type Shape,
} from "./shapes";
import * as tl from "./timeline";

const PIXELS_PER_SECOND = 120;
// once the story is known it plays faster
const QUICK_SECONDS = 5;
const GHOST_DOTS = 5200;
const FAR_STARS = 2600;
const THREAD_ENDS: Point[] = [
  [-2.3, 1.5, -1],
  [-3.2, 0.5, -1],
  [-2.5, -1.5, -1],
];
const GLOW: Record<Level, Point> = {
  high: [1, 0.3, 0.22],
  medium: [1, 0.62, 0.14],
  low: [0.44, 0.95, 0.76],
};
// high breaks apart, medium flickers and low glows calmly
const ENDING: Record<Level, string> = {
  high: "uCrack",
  medium: "uFlicker",
  low: "uCalm",
};
const SCROLL_KEYS = /^(Arrow(Up|Down)|Page(Up|Down)|Home|End| )$/;

export interface SceneState {
  playing: boolean;
  verdict: boolean;
  caption: string;
  button: "Pause" | "Play" | "Replay";
  fps: number;
}

export interface SceneEvents {
  onChange(change: Partial<SceneState>): void;
  onProgress(fraction: number): void;
  onHoverMark(mark: number): void;
  onOpenMark(mark: number): void;
}

interface Tag {
  element: HTMLElement;
  anchor: THREE.Vector3;
  shown: boolean;
  x: number;
  y: number;
}

interface Thread {
  line: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  tag: Tag;
}

const isSmall = () => innerWidth < 760;

export class Scene {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 200);
  private group = new THREE.Group();
  private geometry = new THREE.BufferGeometry();
  private material: THREE.ShaderMaterial;
  private farStars: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private ghost: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;

  private dotCount = isSmall() ? 13000 : 22000;
  private dots = makeDots(this.dotCount);
  private print: Print = this.dots.idle;
  // stars to print, print to envelope, open envelope to the print of the email
  private segment = -1;

  private tagBox = document.createElement("div");
  private track = document.createElement("div");
  private tags: Tag[] = [];
  private threads: Thread[] = [];
  private ghostTag: Tag | null = null;

  private state: SceneState = {
    playing: false,
    verdict: false,
    caption: "",
    button: "Pause",
    fps: 0,
  };
  private mode: "intro" | "play" | "rewind" = "intro";
  private timeline: tl.Timeline | null = null;
  private keyframes = tl.makeKeyframes(null, isSmall());
  private score = 0;
  private position = 0;
  private caught = false;
  private pose = HOME;
  private poses = makePoses(this.dots.idle.markCenters, isSmall());
  private level: Level = "low";
  private speed = 1;
  private time = -4;
  private targetTime = 0;
  private autoplay = false;
  private autoScroll = 0;

  private mouse = new THREE.Vector2();
  private lampPoint = new THREE.Vector3(99, 99, 0);
  private lampStrength = 0.8;
  private lightsOff = false;
  private darkness = 0;
  private highlighted = -1;
  private lifted = new Float32Array(MAX_MARKS);
  private turn = { x: 0, y: 0 };

  private quality = isSmall() ? 2 : 3;
  private clock = 0;
  private lastFrame = performance.now();
  private fpsTime = 0;
  private fpsFrames = 0;
  private frameId = 0;
  private listeners = new AbortController();

  // throws when the browser has no webgl
  constructor(
    private host: HTMLElement,
    private events: SceneEvents,
    private reducedMotion: boolean,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.setClearColor(0x05040b, 1);
    this.camera.position.set(0, 0, 9);

    this.farStars = this.makeFarStars();
    this.ghost = this.makeGhost();
    this.material = this.makeStoryMaterial();
    const cloud = new THREE.Points(this.geometry, this.material);
    cloud.frustumCulled = false;
    this.group.add(cloud, this.ghost);
    this.scene.add(this.farStars, this.group);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const size = new THREE.Vector2(innerWidth, innerHeight);
    this.composer.addPass(new UnrealBloomPass(size, 0.45, 0.45, 0.2));
    this.composer.addPass(new ShaderPass(CopyShader));

    this.tagBox.className = "tags";
    host.append(this.renderer.domElement, this.tagBox, this.track);
    this.setTrackHeight();
    this.listen();
    this.frameId = requestAnimationFrame(this.frame);
  }

  dispose(): void {
    cancelAnimationFrame(this.frameId);
    this.listeners.abort();
    this.clearStory();
    this.host.replaceChildren();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  play(result: Result, quick: boolean): void {
    this.clearStory();
    if (this.mode === "play") this.time = 0;
    this.score = result.score;
    this.level = result.level;
    const marks = result.marks.slice(0, MAX_MARKS);
    const { stars, parts } = this.dots;
    this.print = makePrint(result.seed, marks.length, stars, parts);
    this.segment = -1;

    const ghostMark = marks.findIndex((mark) => mark.name === "brand_impersonation");
    this.timeline = tl.makeTimeline(marks.length, ghostMark, result.traces.length > 0);
    this.keyframes = tl.makeKeyframes(this.timeline, isSmall());
    marks.forEach((mark, k) => this.addMarkTag(mark.title, k));
    result.traces.forEach((trace, k) => this.addThread(trace, THREAD_ENDS[k]));
    if (ghostMark >= 0) {
      this.ghost.visible = true;
      const text = "Second print: someone else sent it";
      this.ghostTag = this.addTag(text, [1.52, -1.48, -0.7], "ghost");
    }
    this.material.uniforms.uLevel.value.set(...GLOW[result.level]);
    this.speed = quick ? this.timeline.end / QUICK_SECONDS : 1;

    this.mode = "play";
    this.setTrackHeight();
    this.targetTime = 0;
    this.lampStrength = 0.5;
    this.startAutoplay(0);
    this.autoplay = !this.reducedMotion;
    this.update({ playing: true });
  }

  // plays backwards to the start page
  rewind(): void {
    this.mode = "rewind";
    this.autoplay = false;
    this.targetTime = 0;
  }

  replay(): void {
    this.speed = 1;
    this.startAutoplay(0);
  }

  togglePlay(): void {
    if (this.autoplay) this.autoplay = false;
    else if (this.atEnd()) this.replay();
    else this.startAutoplay(scrollY);
  }

  allowMotion(): void {
    this.reducedMotion = false;
    if (this.mode === "play") this.startAutoplay(scrollY);
  }

  setLightsOff(off: boolean): void {
    this.lightsOff = off;
  }

  // where the visitor is on the start page
  fly(position: number, caught: boolean): void {
    this.position = position;
    this.caught = caught;
  }

  highlight(mark: number): void {
    this.highlighted = mark;
  }

  private update(change: Partial<SceneState>): void {
    const keys = Object.keys(change) as (keyof SceneState)[];
    if (keys.every((key) => this.state[key] === change[key])) return;
    this.state = { ...this.state, ...change };
    this.events.onChange(change);
  }

  private atEnd(): boolean {
    return !!this.timeline && this.time >= this.timeline.end - 0.1;
  }

  private startAutoplay(from: number): void {
    this.autoScroll = from;
    scrollTo(0, from);
    this.autoplay = true;
  }

  private setTrackHeight(): void {
    const story = this.timeline ? this.timeline.end * PIXELS_PER_SECOND : 0;
    this.track.style.height = `${innerHeight + story}px`;
  }

  private listen(): void {
    const { signal } = this.listeners;
    const passive = { signal, passive: true };
    const movePointer = (event: PointerEvent) => this.movePointer(event);
    const stop = () => {
      if (this.mode === "play") this.autoplay = false;
    };
    addEventListener("pointermove", movePointer, passive);
    addEventListener("pointerdown", movePointer, passive);
    addEventListener("wheel", stop, passive);
    addEventListener("touchstart", stop, passive);
    addEventListener("scroll", () => this.followScroll(), passive);
    addEventListener("resize", () => this.resize(), { signal });
    addEventListener(
      "keydown",
      ({ key, target }) => {
        const onButton = target instanceof HTMLButtonElement;
        if (SCROLL_KEYS.test(key) && !onButton) stop();
      },
      { signal },
    );
  }

  private movePointer(event: PointerEvent): void {
    this.mouse.set(
      (event.clientX / innerWidth) * 2 - 1,
      -(event.clientY / innerHeight) * 2 + 1,
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(this.mouse, this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.3);
    ray.ray.intersectPlane(plane, this.lampPoint);
  }

  private followScroll(): void {
    if (this.mode !== "play" || !this.timeline) return;
    // autoplay scrolls too so only a jump means that a person did it
    if (this.autoplay && Math.abs(scrollY - this.autoScroll) > 4) this.autoplay = false;
    if (this.autoplay) return;
    this.targetTime = Math.min(this.timeline.end, scrollY / PIXELS_PER_SECOND);
  }

  private resize(): void {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
    this.composer.setSize(innerWidth, innerHeight);
    this.keyframes = tl.makeKeyframes(this.timeline, isSmall());
    this.poses = makePoses(this.dots.idle.markCenters, isSmall());
    this.setTrackHeight();
  }

  private addTag(text: string, anchor: Point, kind: string): Tag {
    const element = document.createElement("div");
    element.className = `tag ${kind}`;
    element.textContent = text;
    this.tagBox.append(element);
    const tag = {
      element,
      anchor: new THREE.Vector3(...anchor),
      shown: false,
      x: -999,
      y: -999,
    };
    this.tags.push(tag);
    return tag;
  }

  private addMarkTag(title: string, k: number): void {
    const [x, y, z] = this.print.markCenters[k];
    const { element } = this.addTag(title, [x * 1.07, y * 1.07, z + 0.1], "mark");
    element.addEventListener("pointerenter", () => this.events.onHoverMark(k));
    element.addEventListener("pointerleave", () => this.events.onHoverMark(-1));
    element.addEventListener("click", () => this.events.onOpenMark(k));
  }

  private addThread(trace: Trace, to: Point): void {
    const start = new THREE.Vector3(...this.print.core);
    const end = new THREE.Vector3(...to);
    const middle = start
      .clone()
      .lerp(end, 0.5)
      .add(new THREE.Vector3(0, 0.6, 1.4));
    const curve = new THREE.QuadraticBezierCurve3(start, middle, end);
    const geometry = new THREE.BufferGeometry().setFromPoints(curve.getPoints(90));
    geometry.setDrawRange(0, 0);
    const material = new THREE.LineBasicMaterial({
      color: trace.bad ? 0xff6a55 : 0xb9adff,
      transparent: true,
      blending: THREE.AdditiveBlending,
    });
    const line = new THREE.Line(geometry, material);
    this.group.add(line);
    const tag = this.addTag(trace.target, to, trace.bad ? "dest bad" : "dest");
    this.threads.push({ line, tag });
  }

  private showTag(tag: Tag, shown: boolean): void {
    if (tag.shown === shown) return;
    tag.shown = shown;
    tag.element.classList.toggle("on", shown);
  }

  private clearStory(): void {
    this.tagBox.replaceChildren();
    this.tags = [];
    this.ghostTag = null;
    for (const { line } of this.threads) {
      this.group.remove(line);
      line.geometry.dispose();
      line.material.dispose();
    }
    this.threads = [];
    this.ghost.visible = false;
    this.lifted.fill(0);
  }

  private makePoints(shape: Shape, colors: Float32Array, randoms: Float32Array) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(shape.positions, 3));
    geometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(shape.sizes, 1));
    geometry.setAttribute("aRand", new THREE.BufferAttribute(randoms, 1));
    const material = new THREE.ShaderMaterial({
      vertexShader: simpleVertex,
      fragmentShader: dotFragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPR: { value: this.renderer.getPixelRatio() },
        uSway: { value: 1 },
        uOpacity: { value: 1 },
      },
    });
    return new THREE.Points(geometry, material);
  }

  private makeFarStars() {
    const random = makeRandom(3);
    const positions = new Float32Array(FAR_STARS * 3);
    const colors = new Float32Array(FAR_STARS * 3);
    const sizes = new Float32Array(FAR_STARS);
    const randoms = new Float32Array(FAR_STARS);
    for (let i = 0; i < FAR_STARS; i++) {
      const x = (random() * 2 - 1) * 40;
      const y = (random() * 2 - 1) * 24;
      positions.set([x, y, -20 - random() * 30], i * 3);
      const white = 0.55 + random() * 0.45;
      colors.set([white * 0.8, white * 0.78, white], i * 3);
      sizes[i] = 2.2 + random() * 3.4;
      randoms[i] = random();
    }
    return this.makePoints({ positions, sizes }, colors, randoms);
  }

  // the second print behind the first one, for a sender that is somebody else
  private makeGhost() {
    const random = makeRandom(5);
    const print = makeFingerprint(hash("someone else"), GHOST_DOTS, 0);
    const colors = new Float32Array(GHOST_DOTS * 3);
    for (let i = 0; i < GHOST_DOTS; i++) colors.set([0.8, 0.55, 1], i * 3);
    const points = this.makePoints(print, colors, print.sizes.map(random));
    points.position.set(0.42, -0.28, -0.7);
    points.rotation.z = 0.22;
    points.visible = false;
    return points;
  }

  private makeStoryMaterial() {
    const { stars, curls, colors, delays, randoms, parts } = this.dots;
    const attributes: [string, Float32Array, number][] = [
      ["position", stars.positions.slice(), 3],
      ["aFrom", stars.positions.slice(), 3],
      ["aToS", stars.sizes.slice(), 1],
      ["aFromS", stars.sizes.slice(), 1],
      ["aReg", this.dots.idle.marks.slice(), 1],
      ["aCurl", curls, 3],
      ["aColor", colors, 3],
      ["aDelay", delays, 1],
      ["aRand", randoms, 1],
      ["aPart", parts, 1],
    ];
    for (const [name, values, size] of attributes) {
      this.geometry.setAttribute(name, new THREE.BufferAttribute(values, size));
    }
    return new THREE.ShaderMaterial({
      vertexShader: storyVertex,
      fragmentShader: dotFragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPR: { value: this.renderer.getPixelRatio() },
        uLamp: { value: 0 },
        uMouse: { value: new THREE.Vector3(99, 99, 0) },
        uP: { value: 0 },
        uFlap: { value: 0 },
        uLift: { value: 0 },
        uLetter: { value: 1 },
        uEnv: { value: 1 },
        uShake: { value: 0 },
        uFocus: { value: 7 },
        uSway: { value: 1 },
        uDark: { value: 0 },
        uTint: { value: 0 },
        uTintAmt: { value: 0.8 },
        uCrack: { value: 0 },
        uFlicker: { value: 0 },
        uCalm: { value: 0 },
        uSplit: { value: 0 },
        uSplitStep: { value: new THREE.Vector2() },
        uLevel: { value: new THREE.Vector3(1, 1, 1) },
        uReveal: { value: new Float32Array(MAX_MARKS) },
      },
    });
  }

  private setSegment(segment: number): void {
    if (segment === this.segment) return;
    this.segment = segment;
    const { stars, idle, envelope, open } = this.dots;
    const [from, to] = [
      [stars, idle],
      [idle, envelope],
      [open, this.print],
    ][segment];
    const { marks } = segment === 2 ? this.print : idle;
    this.send("aFrom", from.positions);
    this.send("position", to.positions);
    this.send("aFromS", from.sizes);
    this.send("aToS", to.sizes);
    this.send("aReg", marks);
  }

  private send(name: string, values: Float32Array): void {
    const attribute = this.geometry.getAttribute(name) as THREE.BufferAttribute;
    attribute.copyArray(values);
    attribute.needsUpdate = true;
  }

  private frame = (now: number): void => {
    const passed = (now - this.lastFrame) / 1000;
    // a tab that was in the background must not jump ahead
    const dt = Math.min(0.05, passed);
    this.lastFrame = now;
    this.clock += dt;
    this.measureSpeed(passed);
    this.moveTime(dt);
    this.moveDots();
    this.moveLamp(dt);
    this.moveStory(dt);
    this.moveCamera(dt);
    this.placeTags();
    if (this.quality >= 3) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
    this.frameId = requestAnimationFrame(this.frame);
  };

  private measureSpeed(passed: number): void {
    this.fpsTime += passed;
    this.fpsFrames++;
    if (this.fpsTime < 1) return;
    const fps = this.fpsFrames / this.fpsTime;
    this.update({ fps: Math.round(fps) });
    if (fps < 45 && this.quality > 0 && this.clock > 5) this.lowerQuality();
    this.fpsTime = this.fpsFrames = 0;
  }

  // first the glow goes, then sharpness and dots
  private lowerQuality(): void {
    this.quality--;
    if (this.quality >= 2) return;
    this.renderer.setPixelRatio(1);
    this.composer.setPixelRatio(1);
    for (const { uniforms } of this.materials()) uniforms.uPR.value = 1;
    const share = this.quality ? 0.6 : 0.35;
    this.geometry.setDrawRange(0, Math.floor(this.dotCount * share));
  }

  private materials(): THREE.ShaderMaterial[] {
    return [this.material, this.farStars.material, this.ghost.material];
  }

  private moveTime(dt: number): void {
    if (this.mode === "play" && this.autoplay && this.timeline) {
      const end = this.timeline.end * PIXELS_PER_SECOND;
      this.autoScroll = Math.min(
        end,
        this.autoScroll + dt * this.speed * PIXELS_PER_SECOND,
      );
      scrollTo(0, this.autoScroll);
      this.targetTime = this.autoScroll / PIXELS_PER_SECOND;
      if (this.autoScroll >= end) this.autoplay = false;
    }
    if (this.mode === "intro") {
      this.time = this.reducedMotion ? 0 : Math.min(0, this.time + dt);
    } else {
      this.time += (this.targetTime - this.time) * Math.min(1, dt * 6);
    }
    if (this.mode === "rewind" && this.time < 0.03) this.showIntro();
  }

  private showIntro(): void {
    this.mode = "intro";
    this.time = 0;
    this.timeline = null;
    this.keyframes = tl.makeKeyframes(null, isSmall());
    this.clearStory();
    this.setTrackHeight();
    scrollTo(0, 0);
    this.lampStrength = 0.8;
    this.update({ playing: false, verdict: false, caption: "" });
  }

  private moveDots(): void {
    const { time } = this;
    const uniforms = this.material.uniforms;
    this.setSegment(time < 0 ? 0 : time < tl.OPEN_END ? 1 : 2);
    uniforms.uP.value = [
      (time + 4) / 4,
      time / tl.GATHER,
      (time - tl.OPEN_END) / tl.PRINT_TIME,
    ][this.segment];
    const opening = this.segment === 1;
    const lift = tl.span(time, tl.LIFT_START, tl.LIFT_TIME);
    uniforms.uFlap.value = opening
      ? FLAP_OPEN * tl.span(time, tl.FLAP_START, tl.FLAP_TIME)
      : 0;
    uniforms.uLift.value = opening ? LIFT * lift : 0;
    // the letter fades while it is inside the closed envelope
    const fade = tl.span(time, 0, 2) - tl.span(time, tl.LIFT_START, 1.6);
    uniforms.uLetter.value = opening ? 1 - 0.88 * fade : 1;
    uniforms.uEnv.value =
      this.segment === 2 ? 1 - 0.3 * tl.span(time, tl.OPEN_END, tl.PRINT_TIME) : 1;
    for (const { uniforms } of this.materials()) {
      uniforms.uTime.value = this.clock;
      uniforms.uSway.value = this.reducedMotion ? 0 : 1;
    }
  }

  private moveLamp(dt: number): void {
    const uniforms = this.material.uniforms;
    this.darkness += ((this.lightsOff ? 1 : 0) - this.darkness) * Math.min(1, dt * 5);
    uniforms.uDark.value = this.darkness;
    this.farStars.material.uniforms.uOpacity.value = 1 - 0.65 * this.darkness;
    const strength = this.mode === "play" ? 1 : this.lampStrength;
    uniforms.uLamp.value += (strength - uniforms.uLamp.value) * Math.min(1, dt * 3);
    uniforms.uMouse.value.copy(this.lampPoint);
  }

  private moveStory(dt: number): void {
    const uniforms = this.material.uniforms;
    const { timeline, time } = this;
    this.moveTour(dt);
    if (!timeline) return;
    const verdict = time >= timeline.verdict;
    this.moveMarks(timeline, dt);
    this.moveThreads(timeline);
    this.moveGhost(timeline);
    const nervous = (this.score / 100) * 0.03 * tl.clamp01((time - tl.MARKS_START) / 2);
    const ending = tl.span(time, timeline.verdict, 2);
    // trembling dots would blur the ending
    uniforms.uShake.value = this.reducedMotion ? 0 : nervous * (1 - ending);
    this.showEnding(ending);

    this.events.onProgress(tl.clamp01(time / timeline.end));
    this.update({
      verdict,
      caption: tl.captionAt(time, timeline),
      button: this.autoplay ? "Pause" : this.atEnd() ? "Replay" : "Play",
    });
  }

  // the start page changes the print while people fly through it
  private moveTour(dt: number): void {
    const uniforms = this.material.uniforms;
    const position = this.timeline ? 0 : this.position;
    const move = this.reducedMotion ? 1 : Math.min(1, dt * 9);
    const ease = (from: number, to: number) => from + (to - from) * move;
    this.pose = mix(this.pose, poseAt(position, this.poses), move);
    const near = (step: number) => tl.clamp01(1 - Math.abs(position - step));
    uniforms.uSplit.value = ease(uniforms.uSplit.value, near(SPLIT_STEP));
    if (this.timeline) return;

    uniforms.uSplitStep.value.set(...(isSmall() ? [1.45, 0] : [0, -1.5]));
    uniforms.uShake.value = 0;
    const reveal: Float32Array = uniforms.uReveal.value;
    reveal.forEach((value, k) => {
      reveal[k] = ease(value, near(k + 1) * 1.2);
    });
    const broken = this.caught ? near(QUIZ_STEP) : 0;
    if (broken) {
      this.level = "high";
      uniforms.uLevel.value.set(...GLOW.high);
    }
    this.showEnding(ease(uniforms.uTint.value, broken));
  }

  private showEnding(strength: number): void {
    const uniforms = this.material.uniforms;
    uniforms.uTint.value = strength;
    for (const [level, name] of Object.entries(ENDING)) {
      uniforms[name].value = level === this.level ? strength : 0;
    }
  }

  // with the lights off a tag only shows when the lamp is near it
  private isLit(tag: Tag): boolean {
    if (!this.lightsOff) return true;
    const x = ((this.mouse.x + 1) / 2) * innerWidth;
    const y = ((1 - this.mouse.y) / 2) * innerHeight;
    return Math.hypot(tag.x - x, tag.y - y) < 130;
  }

  // on a phone the verdict covers most of the screen
  private isCrowded(): boolean {
    return isSmall() && this.state.verdict;
  }

  private moveMarks(timeline: tl.Timeline, dt: number): void {
    const reveal: Float32Array = this.material.uniforms.uReveal.value;
    const picked = this.highlighted;
    for (let k = 0; k < MAX_MARKS; k++) {
      let goal = 0;
      if (picked >= 0 && picked < timeline.marks) goal = picked === k ? 0.8 : -0.65;
      this.lifted[k] += (goal - this.lifted[k]) * Math.min(1, dt * 8);
      const start = tl.MARKS_START + k * tl.MARK_GAP;
      const shown = k < timeline.marks ? tl.clamp01((this.time - start) / 1.4) : 0;
      reveal[k] = shown * (1 + this.lifted[k]);
      if (k >= timeline.marks) continue;
      const tag = this.tags[k];
      const roomFor = !this.isCrowded() || picked === k;
      this.showTag(tag, this.time >= start + 0.3 && this.isLit(tag) && roomFor);
      tag.element.classList.toggle("hot", picked === k);
    }
  }

  private moveThreads(timeline: tl.Timeline): void {
    this.threads.forEach(({ line, tag }, k) => {
      const drawn = tl.clamp01((this.time - timeline.traces - k * 0.6) / 2);
      line.geometry.setDrawRange(0, Math.floor(91 * drawn));
      line.material.opacity = 0.85 - 0.7 * this.darkness;
      this.showTag(tag, drawn >= 1 && this.isLit(tag) && !this.isCrowded());
    });
  }

  private moveGhost(timeline: tl.Timeline): void {
    if (!this.ghostTag) return;
    const start = tl.MARKS_START + timeline.ghostMark * tl.MARK_GAP + 0.4;
    const shown = tl.span(this.time, start, 2);
    const light = 1 - 0.8 * this.darkness;
    this.ghost.material.uniforms.uOpacity.value = shown * 0.55 * light;
    const visible = shown > 0.5 && this.isLit(this.ghostTag) && !this.isCrowded();
    this.showTag(this.ghostTag, visible);
  }

  private moveCamera(dt: number): void {
    const { camera, group, mouse, turn, clock } = this;
    const [, distance, x, y, scale, turnY, turnX] = tl.viewAt(
      this.time,
      this.keyframes,
    );
    const smooth = Math.min(1, dt * 3);
    const tilt = this.reducedMotion ? 0 : 1;
    const { pose } = this;
    group.scale.setScalar(scale);
    turn.y +=
      ((mouse.x * 0.28 + Math.sin(clock * 0.3) * 0.05) * tilt - turn.y) * smooth;
    turn.x += (-mouse.y * 0.16 * tilt - turn.x) * smooth;
    group.rotation.set(
      turnX + turn.x + pose.turnX,
      turnY + turn.y + pose.turnY,
      pose.roll,
    );
    // move the print so that the anchor and not its middle is in view
    const target = new THREE.Vector3(x + pose.x, y + pose.y, 0);
    const anchor = new THREE.Vector3(pose.anchorX, pose.anchorY, pose.anchorZ);
    group.position
      .copy(target)
      .sub(anchor.multiplyScalar(scale).applyEuler(group.rotation));
    this.farStars.position.z = pose.stars;
    this.farStars.rotation.z = clock * 0.004 * tilt;
    camera.position.z = distance + pose.distance;
    camera.position.x += (mouse.x * 0.25 * tilt - camera.position.x) * smooth * 0.5;
    camera.lookAt(0, 0, 0);
    this.material.uniforms.uFocus.value = camera.position.distanceTo(target);
  }

  private placeTags(): void {
    this.group.updateMatrixWorld();
    for (const tag of this.tags) {
      const point = this.group.localToWorld(tag.anchor.clone()).project(this.camera);
      const x = ((point.x + 1) / 2) * innerWidth;
      const y = ((1 - point.y) / 2) * innerHeight;
      tag.x = x;
      tag.y = y - 25;
      if (!tag.shown) continue;
      tag.element.style.transform = `translate(${x}px, ${y}px) translate(-50%, -140%)`;
    }
  }
}
