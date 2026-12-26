import { useEffect, useEffectEvent, useRef, useState } from "react";
import { analyzeEmail, analyzeLink, fetchReport, type Result } from "./analysis";
import type { RawEmail } from "./api";
import { AiReport, type Report } from "./components/AiReport";
import { Header } from "./components/Header";
import { StartPage } from "./components/StartPage";
import { Verdict } from "./components/Verdict";
import { LEVELS } from "./labels";
import { SAMPLES } from "./samples";
import { Scene, type SceneState } from "./scene/Scene";

const MAX_BYTES = 5_000_000;
const OUTLOOK_MSG = 0xd0cf11e0;
const START: SceneState = {
  playing: false,
  verdict: false,
  caption: "",
  button: "Pause",
  fps: 0,
};

function prefersLessMotion(): boolean {
  const asked = matchMedia("(prefers-reduced-motion: reduce)").matches;
  return asked && localStorage.getItem("motion") !== "on";
}

export function App() {
  const host = useRef<HTMLDivElement>(null);
  const progress = useRef<HTMLElement>(null);
  const scene = useRef<Scene>(null);
  // only the newest analysis may change the page
  const run = useRef(0);

  const [view, setView] = useState(START);
  const [animated, setAnimated] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(prefersLessMotion);
  const [lampOn, setLampOn] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [raw, setRaw] = useState<RawEmail | null>(null);
  const [report, setReport] = useState<Report>({ status: "loading" });
  const [hoverMark, setHoverMark] = useState(-1);
  const [openMark, setOpenMark] = useState(-1);

  const toggleMark = (mark: number) =>
    setOpenMark((open) => (open === mark ? -1 : mark));

  async function show(
    analyze: () => Promise<Result>,
    email: RawEmail | null,
    sample = "",
  ) {
    const mine = ++run.current;
    setBusy(true);
    setError("");
    try {
      const result = await analyze();
      if (mine !== run.current) return;
      setResult(result);
      setRaw(email);
      setHoverMark(-1);
      setOpenMark(-1);
      history.replaceState(null, "", sample ? "#" + sample : location.pathname);
      if (scene.current) {
        // the full story only plays the first time
        scene.current.play(result, localStorage.getItem("story") === "seen");
      } else setView({ ...START, playing: true, verdict: true });
      if (email) void writeReport(email);
    } catch (error) {
      if (mine !== run.current) return;
      goBack();
      setError((error as Error).message);
    } finally {
      if (mine === run.current) setBusy(false);
    }
  }

  async function writeReport(email: RawEmail) {
    const mine = run.current;
    setReport({ status: "loading" });
    let answer: Report;
    try {
      answer = { status: "done", text: await fetchReport(email) };
    } catch {
      answer = { status: "failed" };
    }
    if (mine === run.current) setReport(answer);
  }

  function goBack() {
    history.replaceState(null, "", location.pathname);
    if (!scene.current) setView(START);
    else if (view.playing) scene.current.rewind();
  }

  function openText(text: string) {
    const email = text.trimStart();
    const word = email.trim();
    if (!word) setError("Paste an email or a link first.");
    else if (/\s/.test(word)) void show(() => analyzeEmail(email), email);
    else if (/^[^@/:]+@[^@/:]+$/.test(word)) {
      setError("That is only an address. Paste the full email.");
    } else void show(() => analyzeLink(word), null);
  }

  async function openFile(file: File) {
    if (file.size > MAX_BYTES) return setError("That file is larger than 5 MB.");
    const email = await file.arrayBuffer();
    // the analyzer would read an outlook file as an empty and clean email
    if (email.byteLength > 3 && new DataView(email).getUint32(0) === OUTLOOK_MSG) {
      return setError("Outlook .msg files are not supported. Save the email as .eml.");
    }
    await show(() => analyzeEmail(email), email);
  }

  function openSample(key: string) {
    const { raw } = SAMPLES[key];
    void show(() => analyzeEmail(raw), raw, key);
  }

  function turnMotionOn() {
    localStorage.setItem("motion", "on");
    setReducedMotion(false);
    scene.current?.allowMotion();
  }

  const startScene = useEffectEvent(() => {
    const events = {
      onChange: (change: Partial<SceneState>) =>
        setView((view) => ({ ...view, ...change })),
      onProgress: (fraction: number) => {
        progress.current!.style.width = `${fraction * 100}%`;
      },
      onHoverMark: setHoverMark,
      onOpenMark: toggleMark,
    };
    try {
      scene.current = new Scene(host.current!, events, reducedMotion);
    } catch {
      // without webgl the result simply shows right away
      setAnimated(false);
    }
  });
  useEffect(() => {
    startScene();
    return () => {
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    if (view.verdict && animated) localStorage.setItem("story", "seen");
  }, [view.verdict, animated]);

  const openLinkedSample = useEffectEvent(() => {
    const key = location.hash.slice(1);
    if (Object.hasOwn(SAMPLES, key)) openSample(key);
  });
  useEffect(() => openLinkedSample(), []);

  useEffect(() => scene.current?.setLightsOff(lampOn), [lampOn]);
  useEffect(() => {
    scene.current?.highlight(hoverMark >= 0 ? hoverMark : openMark);
  }, [hoverMark, openMark]);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const typing = event.target instanceof HTMLTextAreaElement;
    const shortcut = event.ctrlKey || event.metaKey || event.altKey;
    if (event.key.toLowerCase() === "l" && !typing && !shortcut) setLampOn(!lampOn);
  });
  const onDrop = useEffectEvent((event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer?.files[0];
    if (file) void openFile(file);
  });
  useEffect(() => {
    const { signal, abort } = listenerScope();
    addEventListener("keydown", (event) => onKey(event), { signal });
    addEventListener("drop", (event) => onDrop(event), { signal });
    addEventListener(
      "dragover",
      (event) => {
        event.preventDefault();
        setDragging(true);
      },
      { signal },
    );
    addEventListener(
      "dragleave",
      (event) => {
        if (!event.relatedTarget) setDragging(false);
      },
      { signal },
    );
    return abort;
  }, []);

  const { playing, verdict, caption } = view;
  return (
    <>
      <div ref={host} aria-hidden="true" />
      <Header
        fps={view.fps}
        lampOn={lampOn}
        onLamp={() => setLampOn(!lampOn)}
        onMotion={animated && reducedMotion ? turnMotionOn : undefined}
      />
      <StartPage
        hidden={playing}
        busy={busy}
        error={error}
        onText={openText}
        onFile={openFile}
        onSample={openSample}
        animate={!reducedMotion}
        onFly={(position, caught) => scene.current?.fly(position, caught)}
      />
      {dragging && <div className="drop">Drop the .eml to analyze it</div>}
      <div className={caption ? "caption on" : "caption"}>{caption}</div>
      <div
        className={verdict ? "player covered" : "player"}
        hidden={!playing || !animated}
      >
        <div className="prog">
          <i ref={progress} />
        </div>
        <div className="prow">
          <button className="btn" onClick={() => scene.current?.togglePlay()}>
            {view.button}
          </button>
          <span>Scroll to move through it, scroll back to rewind</span>
        </div>
      </div>
      <p className="sr" role="status">
        {result &&
          verdict &&
          `${LEVELS[result.level].word}, ${result.score} out of 100`}
      </p>
      {result && (
        <Verdict
          result={result}
          visible={verdict}
          openMark={openMark}
          onOpenMark={toggleMark}
          onHoverMark={setHoverMark}
          onAgain={goBack}
          onReplay={animated ? () => scene.current?.replay() : undefined}
        >
          {raw && (
            <AiReport
              key={result.seed}
              report={report}
              visible={verdict}
              animate={!reducedMotion}
              onRetry={() => writeReport(raw)}
            />
          )}
        </Verdict>
      )}
    </>
  );
}

function listenerScope() {
  const controller = new AbortController();
  return { signal: controller.signal, abort: () => controller.abort() };
}
