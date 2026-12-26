"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { IN_APP } from "./app-shell";
import { transcribeAudio } from "./integrations";
import { dropRecording, keepRecording, keptRecordings } from "./recordings";
import { useUnfinished } from "./unfinished";
import { keptMessage, problemFromMicrophone, problemMessage, VoiceError, type Recording, type VoiceProblemCode } from "./voice";

export type VoiceState = "idle" | "starting" | "recording" | "working";

/** Speech is clear at this rate, and a part stays far below the 4 MB upload limit whatever the browser really uses. */
const BITS = 64_000;
/** A long recording is kept in parts of this length, so talking for ten minutes still fits and a crash loses little. */
const PART_MS = 2 * 60_000;

type Session = {
  place: string;
  stream: MediaStream;
  recorder: MediaRecorder | null;
  parts: Recording[];
  saving: Promise<unknown>;
  timer?: ReturnType<typeof setInterval>;
  discard: boolean;
};

const onApple = () => typeof navigator !== "undefined"
  && (/iPhone|iPad/.test(navigator.userAgent) || (navigator.userAgent.includes("Mac") && navigator.maxTouchPoints > 1));

/**
 * The one recorder behind every microphone in helm. A recording is kept on this device from the moment it stops until
 * its words have been handed to `onText`, so nothing that goes wrong in between can lose it.
 * `place` names the field: a recording left behind there is offered again the next time it is on screen.
 */
export function useVoice({ place, onText, active = true, shown = true }: {
  place: string;
  /**
   * Called with the words, and the place they were spoken for (it may no longer be the one on screen).
   * Answer false when they ended up nowhere, and the recording is kept.
   */
  onText: (text: string, place: string) => void | false | Promise<void | false>;
  /** False while its sheet is closed. */
  active?: boolean;
  /** False while its message is out of sight, though a recording may still be finishing. */
  shown?: boolean;
}) {
  const [state, setState] = useState<VoiceState>("idle");
  const [secs, setSecs] = useState(0);
  const [problem, setProblem] = useState<VoiceProblemCode | null>(null);
  const [kept, setKept] = useState<Recording[]>([]);
  const session = useRef<Session | null>(null);
  const attempt = useRef(0); // Cancelling, or leaving, makes whatever is under way stale.
  const alive = useRef(true);
  const writing = useRef<Recording[] | null>(null);
  const latest = useRef(onText);
  latest.current = onText;
  const placeNow = useRef(place);
  placeNow.current = place;

  useUnfinished(state !== "idle" || (shown && kept.length > 0));

  /** Record until told otherwise, saving each part as it ends. */
  function recordPart(s: Session) {
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(s.stream, { audioBitsPerSecond: BITS });
    } catch {
      recorder = new MediaRecorder(s.stream);
    }
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data?.size) chunks.push(e.data);
    };
    recorder.onstop = () => {
      const type = chunks[0]?.type || recorder.mimeType || "";
      const blob = new Blob(chunks, { type });
      if (blob.size && !s.discard) {
        const part: Recording = { id: crypto.randomUUID(), place: s.place, type, at: Date.now(), blob };
        s.parts.push(part);
        s.saving = Promise.all([s.saving, keepRecording(part)]);
      }
      // Stopped by the person, or by the phone (a call, the microphone taken away): either way that was the end.
      if (s.recorder === recorder) void finish(s);
    };
    recorder.start();
    s.recorder = recorder;
  }

  function nextPart(s: Session) {
    const ending = s.recorder;
    if (ending?.state !== "recording") return;
    s.recorder = null;
    ending.stop();
    try {
      recordPart(s);
    } catch {
      s.recorder = ending; // The microphone is gone: its onstop, still to come, ends the recording.
    }
  }

  async function finish(s: Session) {
    if (session.current !== s) return;
    session.current = null;
    clearInterval(s.timer);
    s.stream.getTracks().forEach((t) => t.stop());
    const mine = attempt.current;
    if (alive.current && !s.discard) setState("working");
    await s.saving;
    if (s.discard) {
      await Promise.all(s.parts.map((p) => dropRecording(p.id)));
      return;
    }
    if (!alive.current || mine !== attempt.current) return; // Kept on the device for next time.
    if (!s.parts.length) {
      setState("idle");
      setProblem("nothing_heard");
      return;
    }
    if (s.place === placeNow.current) setKept((k) => [...k, ...s.parts]);
    await write(s.parts);
  }

  async function write(parts: Recording[]) {
    if (!parts.length || writing.current) return;
    writing.current = parts;
    const mine = attempt.current;
    const current = () => alive.current && mine === attempt.current;
    setProblem(null);
    setState("working");
    try {
      const words: string[] = [];
      for (const part of parts) {
        const text = (await transcribeAudio(part.blob)).trim();
        if (text) words.push(text);
      }
      if (!current()) return;
      if (!words.length) throw new VoiceError("nothing_heard");
      if ((await latest.current(words.join(" "), parts[0].place)) === false) return;
      // Written down: the recordings have done their job.
      const done = new Set(parts.map((p) => p.id));
      if (alive.current) setKept((k) => k.filter((r) => !done.has(r.id)));
      await Promise.all(parts.map((p) => dropRecording(p.id)));
    } catch (error) {
      if (current()) setProblem(error instanceof VoiceError ? error.code : "service_down");
    } finally {
      if (writing.current === parts) writing.current = null;
      if (current()) setState("idle");
    }
  }

  async function start() {
    if (session.current || writing.current || state !== "idle") return;
    setProblem(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setProblem("unsupported");
      return;
    }
    const mine = ++attempt.current;
    const at = place;
    setState("starting");
    setSecs(0);
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (mine !== attempt.current || !alive.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const s: Session = { place: at, stream, recorder: null, parts: [], saving: Promise.resolve(), discard: false };
      recordPart(s);
      session.current = s;
      let ticks = 0;
      s.timer = setInterval(() => {
        ticks += 1;
        setSecs(ticks);
        if (ticks % (PART_MS / 1000) === 0) nextPart(s);
      }, 1000);
      setState("recording");
    } catch (error) {
      stream?.getTracks().forEach((t) => t.stop());
      if (mine !== attempt.current || !alive.current) return;
      setState("idle");
      setProblem(problemFromMicrophone(error));
    }
  }

  function stop() {
    const recorder = session.current?.recorder;
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }

  /** Throw this recording away, because the person said so. */
  function cancel() {
    attempt.current += 1;
    const s = session.current;
    if (s) {
      s.discard = true;
      stop();
    }
    if (writing.current) {
      const gone = new Set(writing.current.map((r) => r.id));
      writing.current = null;
      setKept((k) => k.filter((r) => !gone.has(r.id)));
      gone.forEach((id) => void dropRecording(id));
    }
    setState("idle");
    setProblem(null);
  }

  async function discard() {
    const gone = kept;
    setKept([]);
    setProblem(null);
    await Promise.all(gone.map((r) => dropRecording(r.id)));
  }

  const load = useCallback(async () => {
    const found = await keptRecordings(place);
    if (alive.current && placeNow.current === place && !session.current && !writing.current) setKept(found);
    return found;
  }, [place]);

  // Offer what was left behind here last time.
  useEffect(() => {
    if (!active) return;
    setKept([]);
    setProblem(null);
    void load();
  }, [active, load]);

  // Leaving the page or the sheet ends the recording but keeps it.
  useEffect(() => {
    alive.current = active;
    if (!active) return;
    return () => {
      alive.current = false;
      attempt.current += 1;
      writing.current = null;
      stop();
      setState("idle");
    };
  }, [active]);

  // On a phone, going to another app can end the recording or helm itself: save what has been said so far.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden" && session.current && window.matchMedia("(pointer: coarse)").matches) nextPart(session.current);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const message = problem ? problemMessage(problem, { kept: kept.length > 0, apple: onApple(), app: IN_APP })
    : kept.length && state === "idle" ? keptMessage(kept) : null;

  return {
    state, secs, problem, message,
    /** Recordings waiting here: "Try again" writes them down, "Delete" lets them go. */
    waiting: kept.length,
    start, stop, cancel, discard, load,
    retry: () => write(kept),
    toggle: () => (state === "recording" ? stop() : void start()),
  };
}

export type Voice = ReturnType<typeof useVoice>;
