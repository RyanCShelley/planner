"use client";

import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import { useEffect, useRef, useState } from "react";
import { transcribeAudio } from "@/lib/integrations";

/**
 * Multimodal rich-text editor (bold, italic, headings, lists, quotes, links, voice dictation, image/note chips).
 * Stores HTML; nothing saves on its own: `onChange` gets the draft and the caller saves it.
 */
export function RichText({
  value,
  onChange,
  label,
  placeholder,
}: {
  value: string;
  onChange?: (html: string) => void;
  label: string;
  placeholder?: string;
}) {
  const editable = !!onChange;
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
        ? { class: "rich min-h-[5.5rem] text-sm leading-relaxed text-[#252825] outline-none", "aria-label": label, role: "textbox", "aria-multiline": "true" }
        : { class: "rich text-sm leading-relaxed text-[#252825]", "aria-label": label, role: "article" },
    },
    onUpdate: ({ editor }) => {
      const html = editor.getHTML();
      onChange?.(html === "<p></p>" ? "" : html);
    },
  });

  useEffect(() => {
    if (!editor || editable || editor.getHTML() === value) return;
    editor.commands.setContent(value, { emitUpdate: false });
  }, [editor, editable, value]);

  return (
    <div className="space-y-2">
      {editable && editor && <Toolbar editor={editor} />}
      <EditorContent editor={editor} />
    </div>
  );
}

type Ed = NonNullable<ReturnType<typeof useEditor>>;

function Toolbar({ editor }: { editor: Ed }) {
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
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
        on ? "bg-[#EAF1EF] font-semibold text-[#0B2436]" : "text-[#64716D] hover:bg-[#F3F6F5] hover:text-[#0B2436]"
      }`}
    >
      {children}
    </button>
  );

  const c = () => editor.chain().focus();

  function link() {
    if (s.link) return c().unsetLink().run();
    const url = window.prompt("Link URL:");
    if (url) c().setLink({ href: /^https?:\/\//.test(url) ? url : `https://${url}` }).run();
  }

  function linkNote() {
    const title = window.prompt("Link note title:");
    if (title?.trim()) c().insertContent(` [[${title.trim()}]] `).run();
  }

  async function toggleVoice() {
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
        } finally {
          setTranscribing(false);
        }
      };
      recorderRef.current = mr;
      mr.start();
      setRecording(true);
    } catch {
      setRecording(false);
    }
  }

  return (
    <div role="toolbar" aria-label="Format" className="flex flex-wrap items-center gap-0.5 border-b border-[#E4E7E5] pb-1.5">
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
      <B on={s.link} label="Link URL" run={link}>
        🔗
      </B>
      <B label="Link Note" run={linkNote}>
        📝
      </B>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={toggleVoice}
        title={recording ? "Stop dictation" : "Voice dictation"}
        className={`ml-auto inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium transition ${
          recording
            ? "bg-[#FCF2EF] text-[#B4422D]"
            : "text-[#64716D] hover:bg-[#F3F6F5] hover:text-[#0B2436]"
        }`}
      >
        <span>🎤</span>
        <span>{recording ? "Stop" : transcribing ? "Transcribing…" : "Voice"}</span>
      </button>
    </div>
  );
}
