// What voice capture needs to know about recordings: what kind of file each one is, and what to say when one fails.
// Kept free of browser and Supabase imports so it can be tested on its own (lib/voice.test.ts).

export type VoiceProblemCode =
  | "permission" | "no_microphone" | "microphone_busy" | "unsupported"
  | "nothing_heard" | "not_set_up" | "service_down" | "unreadable" | "offline" | "too_long" | "too_many" | "signed_out";

export class VoiceError extends Error {
  code: VoiceProblemCode;
  constructor(code: VoiceProblemCode) {
    super(code);
    this.name = "VoiceError";
    this.code = code;
  }
}

/**
 * The upload's file name, from the recording's real type. iPhone Safari records MP4 audio and Chrome records WebM; the
 * transcription service goes by the name, so an iPhone recording called "capture.webm" is refused.
 */
export function audioFileName(type: string): string {
  const kind = type.split(";")[0].trim().toLowerCase();
  const ext = /mp4|m4a|aac/.test(kind) ? "m4a"
    : kind.includes("ogg") ? "ogg"
    : kind.includes("wav") ? "wav"
    : kind.includes("mpeg") || kind.includes("mp3") ? "mp3"
    : kind.includes("webm") ? "webm"
    : null;
  return ext ? `capture.${ext}` : "capture"; // Unknown: the server works it out from the audio itself.
}

const CODES = new Set<string>(["nothing_heard", "not_set_up", "service_down", "unreadable", "too_long", "too_many", "signed_out"]);

/** Why the server couldn't transcribe: its own reason when it gave one, otherwise the status. */
export function problemFromResponse(status: number, body: unknown): VoiceProblemCode {
  const detail = (body as { detail?: { code?: unknown } } | null)?.detail;
  if (detail && typeof detail.code === "string" && CODES.has(detail.code)) return detail.code as VoiceProblemCode;
  if (status === 401 || status === 403) return "signed_out";
  if (status === 413) return "too_long";
  if (status === 415) return "unreadable";
  if (status === 429) return "too_many";
  return "service_down";
}

/** Why the microphone wouldn't start, from the browser's error. */
export function problemFromMicrophone(error: unknown): VoiceProblemCode {
  const name = (error as { name?: string } | null)?.name;
  if (name === "NotAllowedError" || name === "SecurityError") return "permission";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "no_microphone";
  if (name === "NotSupportedError" || name === "TypeError") return "unsupported";
  return "microphone_busy";
}

const MESSAGES: Record<VoiceProblemCode, string> = {
  permission: "The microphone is turned off for helm.",
  no_microphone: "No microphone was found on this device.",
  microphone_busy: "The microphone didn't start. Another app or a call may be using it.",
  unsupported: "This browser can't record audio. You can type instead.",
  nothing_heard: "No words were heard in that recording.",
  not_set_up: "Voice isn't set up on the server, so nothing can be written down yet. The transcription key is missing or no longer works.",
  service_down: "The transcription service isn't answering right now.",
  unreadable: "The transcription service couldn't read that recording.",
  offline: "You're offline, so this can't be written down yet.",
  too_long: "That recording is too long to send.",
  too_many: "That's a lot of requests in one minute. Wait a moment.",
  signed_out: "You've been signed out. Sign in again, then come back here.",
};

/** The reason in plain words. `kept` adds that the recording is safe, so it is only said when it is true. */
export function problemMessage(code: VoiceProblemCode, { kept = false, apple = false, app = false } = {}): string {
  const how = code !== "permission" ? ""
    : app ? " Open the iPhone's Settings, choose helm. and turn on Microphone."
    : apple ? " On iPhone, open Settings, then Apps, Safari, Microphone, and choose Allow. Then try again."
    : " Allow it in the browser's settings for this site, then try again.";
  return `${MESSAGES[code]}${how}${kept ? " Your recording is kept." : ""}`;
}

/** Where a recording belongs, so it comes back in the same place. */
export type Recording = { id: string; place: string; type: string; at: number; blob: Blob };

export function keptMessage(recordings: Pick<Recording, "at">[]): string {
  if (recordings.length > 1) return `${recordings.length} recordings here aren't written down yet.`;
  const at = new Date(recordings[0].at);
  const time = at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const day = at.toDateString() === new Date().toDateString() ? "" : `${at.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, `;
  return `Your recording from ${day}${time} isn't written down yet.`;
}
