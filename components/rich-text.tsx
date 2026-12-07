"use client";

import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import { useEffect, useRef, useState } from "react";
import { transcribeAudio } from "@/lib/integrations";
import { HelmWorkingLabel } from "./ui/helm-working";

/**
 * Multimodal rich-text editor (bold, italic, headings, lists, quotes, links, voice dictation, image/note chips).
 * Stores HTML; nothing saves on its own: `onChange` gets the draft and the caller saves it.
 */
export function RichText({
  value,
  onChange,
  label,
  placeholder,
  minimal = false,
}: {
  value: string;
  onChange?: (html: string) => void;
  label: string;
  placeholder?: string;
  /** Only the link tools (Quick Capture notes, where voice adds tasks instead). */
  minimal?: boolean;
}) {
  const editable = !!onChange;
  // The last HTML this editor reported through onChange, so its own echo isn't mistaken for new content.
  const emitted = useRef<string | null>(null);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] }, link: { openOnClick: !editable, autolink: true } }),
      Placeholder.configure({ placeholder: placeholder ?? "" }),
    ],
    content: value,
    editable,
    immediatelyRender: false,
    editorProps: {
      attributes: editable
        ? { class: "rich min-h-[5.5rem] text-sm leading-relaxed text-[var(--text)] outline-none", "aria-label": label, role: "textbox", "aria-multiline": "true" }
        : { class: "rich text-sm leading-relaxed text-[var(--text)]", "aria-label": label, role: "article" },
    },
    onUpdate: ({ editor }) => {
      const html = editor.getHTML();
      const out = html === "<p></p>" ? "" : html;
      emitted.current = out;
      onChange?.(out);
    },
  });

  // Content that arrives after the editor mounted (a saved doc finishing loading, a different note picked)
  // replaces what's shown. Skipped while you're typing, so a late echo can never move the cursor or eat keys.
  useEffect(() => {
    if (!editor || value === emitted.current) return;
    if (editable && editor.isFocused) return;
    const html = editor.getHTML();
    if ((html === "<p></p>" ? "" : html) === value) return;
    editor.commands.setContent(value, { emitUpdate: false });
  }, [editor, editable, value]);

  return (
    <div className="space-y-2">
      {editable && editor && <Toolbar editor={editor} minimal={minimal} />}
      <EditorContent editor={editor} />
    </div>
  );
}

type Ed = NonNullable<ReturnType<typeof useEditor>>;

function Toolbar({ editor, minimal }: { editor: Ed; minimal: boolean }) {
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      h2: e.isActive("heading", { level: 2 }),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      link: e.isActive("link"),
      href: e.isActive("link") ? String(e.getAttributes("link").href ?? "") : "",
    }),
  });

  const B = ({ on, label, run, children }: { on?: boolean; label: string; run: () => void; children: React.ReactNode }) => (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      title={label}
      onMouseDown={(e) => e.preventDefault()}
      onClick={run}
      className={`grid h-7 min-w-7 place-items-center rounded-md px-1.5 text-xs transition ${
        on ? "bg-[var(--primary-soft)] font-semibold text-[var(--navy)]" : "text-[var(--muted)] hover:bg-[var(--primary-soft)] hover:text-[var(--navy)]"
      }`}
    >
      {children}
    </button>
  );

  const c = () => editor.chain().focus();

  // Opens the link field; on an existing link it edits that link instead of removing it.
  function link() {
    setLinkUrl(linkOpen ? "" : s.href);
    setLinkOpen((open) => !open);
  }

  function removeLink() {
    c().extendMarkRange("link").unsetLink().run();
    setLinkUrl("");
    setLinkOpen(false);
  }

  // Selected text becomes the link; with nothing selected the URL is added as its own link.
  function addLink() {
    const url = linkUrl.trim();
    if (!url) return;
    const href = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    if (s.link) {
      c().extendMarkRange("link").setLink({ href }).run();
    } else if (editor.state.selection.empty) {
      c().insertContent([{ type: "text", text: href, marks: [{ type: "link", attrs: { href } }] }, { type: "text", text: " " }]).run();
    } else {
      c().setLink({ href }).run();
    }
    setLinkUrl("");
    setLinkOpen(false);
  }

  function linkNote() {
    const title = window.prompt("Link note title:");
    if (title?.trim()) c().insertContent(` [[${title.trim()}]] `).run();
  }

  async function toggleVoice() {
    setVoiceError(null);
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (ev) => ev.data.size > 0 && chunksRef.current.push(ev.data);
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        if (!blob.size) return;
        setTranscribing(true);
        try {
          const text = await transcribeAudio(blob);
          if (text.trim()) c().insertContent(`${text.trim()} `).run();
          else setVoiceError("Nothing was heard. Try again.");
        } catch {
          setVoiceError("Couldn't transcribe. Your notes are unchanged; try again.");
        } finally {
          setTranscribing(false);
        }
      };
      recorderRef.current = mr;
      mr.start();
      setRecording(true);
    } catch {
      setRecording(false);
      setVoiceError("Microphone unavailable. Check the browser's microphone permission.");
    }
  }

  return (
    <>
    <div role="toolbar" aria-label="Format" className="flex flex-wrap items-center gap-0.5 border-b border-[var(--line)] pb-1.5">
      {!minimal && <>
      <B on={s.bold} label="Bold" run={() => c().toggleBold().run()}>
        <b>B</b>
      </B>
      <B on={s.italic} label="Italic" run={() => c().toggleItalic().run()}>
        <i>I</i>
      </B>
      <B on={s.h2} label="Heading" run={() => c().toggleHeading({ level: 2 }).run()}>
        H
      </B>
      <B on={s.bullet} label="Bulleted list" run={() => c().toggleBulletList().run()}>
        • List
      </B>
      <B on={s.ordered} label="Numbered list" run={() => c().toggleOrderedList().run()}>
        1. List
      </B>
      <B on={s.quote} label="Quote" run={() => c().toggleBlockquote().run()}>
        “ ”
      </B>
      </>}
      <B on={s.link} label="Link URL" run={link}>
        🔗
      </B>
      {s.href && (
        <a href={s.href} target="_blank" rel="noopener noreferrer" className="grid h-7 place-items-center rounded-md px-1.5 text-xs font-medium text-button underline">
          Open link
        </a>
      )}
      {!minimal && <B label="Link Note" run={linkNote}>
        📝
      </B>}
      {!minimal && <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={toggleVoice}
        aria-label={recording ? "Stop dictation" : "Dictate into notes"}
        title={recording ? "Stop dictation" : "Voice dictation"}
        className={`ml-auto inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium transition ${
          recording
            ? "bg-[var(--danger-bg)] text-[var(--danger)]"
            : "text-[var(--muted)] hover:bg-[var(--primary-soft)] hover:text-[var(--navy)]"
        }`}
      >
        {transcribing ? <HelmWorkingLabel label="Transcribing…" /> : <>
          <span>🎤</span>
          <span>{recording ? "Stop" : "Voice"}</span>
        </>}
      </button>}
    </div>
    {linkOpen && (
      <div className="flex gap-2">
        <input type="url" inputMode="url" autoFocus aria-label="Link URL" placeholder="https://…" value={linkUrl}
          onChange={(event) => setLinkUrl(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") { event.preventDefault(); addLink(); }
            if (event.key === "Escape") { event.preventDefault(); setLinkOpen(false); }
          }}
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-bg px-3 text-base outline-none focus:border-accent" />
        <button type="button" onClick={addLink} disabled={!linkUrl.trim()}
          className="min-h-11 rounded-lg border border-line px-3 text-sm font-medium disabled:opacity-50">{s.link ? "Update link" : "Add link"}</button>
        {s.link && (
          <button type="button" onClick={removeLink} className="min-h-11 rounded-lg px-2 text-sm text-area-coral">Remove</button>
        )}
      </div>
    )}
    {voiceError && <p role="alert" className="text-xs text-area-coral">{voiceError}</p>}
    </>
  );
}
