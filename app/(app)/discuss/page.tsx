"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowUp, ChevronRight, MessageSquare, Plus, Trash2 } from "lucide-react";
import { HelmCompass } from "@/components/brand/helm-compass";
import { MicButton, VoiceProblem } from "@/components/mic-button";
import { HelmWorkingLabel } from "@/components/ui/helm-working";
import { useProjects } from "@/lib/data";
import { today } from "@/lib/dates";
import {
  createDiscussTopic,
  deleteDiscussTopic,
  fetchDiscussTopic,
  fetchDiscussTopics,
  formatTopicDate,
  sendDiscussMessage,
  type DiscussMessage,
  type DiscussTopic,
} from "@/lib/discuss";
import { useUnfinished } from "@/lib/unfinished";
import { useVoice } from "@/lib/use-voice";

export default function DiscussPage() {
  const t = today();
  const { projects } = useProjects();

  const [topics, setTopics] = useState<DiscussTopic[]>([]);
  const [loadingTopics, setLoadingTopics] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTopic, setActiveTopic] = useState<DiscussTopic | null>(null);
  const [messages, setMessages] = useState<DiscussMessage[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);

  // Create topic form
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newProjectId, setNewProjectId] = useState("");
  const [savingTopic, setSavingTopic] = useState(false);

  // Message composer
  const [draft, setDraft] = useState("");
  const voice = useVoice({
    place: `chat:${selectedId ?? ""}`,
    active: selectedId !== null,
    onText: (spoken) => setDraft((cur) => (cur ? `${cur} ${spoken}` : spoken)),
  });
  useUnfinished(!!draft.trim());
  const [sending, setSending] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    fetchDiscussTopics()
      .then((list) => {
        if (!live) return;
        setTopics(list);
        setLoadingTopics(false);
        const param = new URLSearchParams(window.location.search).get("topic");
        if (param && list.some((x) => x.id === param)) setSelectedId(param);
      })
      .catch(() => live && setLoadingTopics(false));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setActiveTopic(null);
      setMessages([]);
      setConfirmDelete(false);
      return;
    }
    let live = true;
    setLoadingThread(true);
    setConfirmDelete(false);
    fetchDiscussTopic(selectedId)
      .then(({ topic, messages: msgs }) => {
        if (!live) return;
        setActiveTopic(topic);
        setMessages(msgs);
        setLoadingThread(false);
      })
      .catch(() => live && setLoadingThread(false));
    return () => {
      live = false;
    };
  }, [selectedId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, sending]);

  const linkedProject = useMemo(
    () => (activeTopic?.project_id ? projects.find((p) => p.id === activeTopic.project_id) ?? null : null),
    [activeTopic?.project_id, projects],
  );

  async function handleCreateTopic(e: React.FormEvent) {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title || savingTopic) return;
    setSavingTopic(true);
    try {
      const created = await createDiscussTopic({
        title,
        project_id: newProjectId || null,
      });
      setTopics((cur) => [created, ...cur]);
      setNewTitle("");
      setNewProjectId("");
      setCreating(false);
      setSelectedId(created.id);
    } finally {
      setSavingTopic(false);
    }
  }

  async function handleSend(e?: React.FormEvent) {
    e?.preventDefault();
    if (!selectedId || !draft.trim() || sending) return;
    const text = draft.trim();
    setDraft("");
    setSending(true);
    const optimistic: DiscussMessage = {
      id: `pending-${Date.now()}`,
      topic_id: selectedId,
      role: "user",
      body: text,
      created_at: new Date().toISOString(),
    };
    setMessages((cur) => [...cur, optimistic]);
    try {
      const res = await sendDiscussMessage(selectedId, text);
      setMessages((cur) => [...cur.filter((m) => m.id !== optimistic.id), res.user_message, res.assistant_message]);
      setActiveTopic(res.topic);
      setTopics((cur) => [res.topic, ...cur.filter((x) => x.id !== res.topic.id)]);
    } catch {
      setMessages((cur) => cur.filter((m) => m.id !== optimistic.id));
      setDraft(text);
    } finally {
      setSending(false);
    }
  }

  async function handleDeleteTopic() {
    if (!selectedId) return;
    const id = selectedId;
    await deleteDiscussTopic(id);
    setTopics((cur) => cur.filter((x) => x.id !== id));
    setSelectedId(null);
  }

  const showDetailOnMobile = Boolean(selectedId);

  return (
    <div className="mx-auto max-w-5xl pb-12">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        {/* Left column: Discuss hero + Your topics */}
        <div className={`min-w-0 space-y-5 ${showDetailOnMobile ? "hidden lg:block" : "block"}`}>
          <header>
            <h1 className="text-[28px] font-bold leading-tight tracking-[-0.02em] text-navy md:text-[34px]">
              Discuss
            </h1>
            <p className="mt-1 text-sm text-muted">A saved chat for every topic</p>
          </header>

          {/* Keep the thread hero card */}
          <section
            aria-label="Start a topic"
            className="rounded-[22px] border border-[#D4E4F7] bg-[#EDF4FC] p-5"
          >
            <h2 className="text-[22px] font-bold leading-tight tracking-[-0.02em] text-navy">
              Keep the thread.
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">
              Start a topic once, then pick up the conversation where you left off.
            </p>
            {!creating ? (
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-white shadow-[0_2px_8px_rgba(23,101,192,0.22)] hover:bg-[var(--primary-hover)]"
              >
                <Plus className="size-4" aria-hidden="true" />
                New topic
              </button>
            ) : (
              <form onSubmit={(e) => void handleCreateTopic(e)} className="mt-4 space-y-2.5">
                <input
                  autoFocus
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  maxLength={140}
                  aria-label="Topic title"
                  placeholder="Topic title (e.g. Code review & ideas)"
                  className="h-10 w-full rounded-xl border border-line bg-white px-3 text-base text-navy outline-none focus:border-primary md:text-sm"
                />
                <select
                  aria-label="Related project (optional)"
                  value={newProjectId}
                  onChange={(e) => setNewProjectId(e.target.value)}
                  className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-navy outline-none focus:border-primary"
                >
                  <option value="">No linked project</option>
                  {projects
                    .filter((p) => p.status !== "done")
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        Project: {p.title}
                      </option>
                    ))}
                </select>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={!newTitle.trim() || savingTopic}
                    className="h-9 rounded-full bg-primary px-4 text-xs font-semibold text-white disabled:opacity-40"
                  >
                    {savingTopic ? "Creating…" : "Create topic"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCreating(false);
                      setNewTitle("");
                      setNewProjectId("");
                    }}
                    className="h-9 rounded-full border border-line bg-white px-3.5 text-xs font-medium text-muted"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </section>

          {/* Your topics card */}
          <section
            aria-labelledby="your-topics-heading"
            className="rounded-[20px] border border-line bg-white p-4 shadow-[0_1px_3px_rgba(16,35,55,0.03)]"
          >
            <h2 id="your-topics-heading" className="mb-2 px-1 text-base font-bold text-navy">
              Your topics
            </h2>

            {loadingTopics ? (
              <div className="space-y-2 py-2" aria-busy="true">
                <div className="h-14 rounded-xl bg-bg" />
                <div className="h-14 rounded-xl bg-bg" />
              </div>
            ) : topics.length === 0 ? (
              <p className="px-1 py-4 text-sm text-muted">
                No topics yet. Tap <span className="font-semibold text-primary">+ New topic</span> to start one.
              </p>
            ) : (
              <ul aria-label="Saved topics" className="divide-y divide-line">
                {topics.map((topic) => {
                  const active = topic.id === selectedId;
                  return (
                    <li key={topic.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(topic.id)}
                        aria-current={active ? "true" : undefined}
                        className={`flex w-full items-center gap-3 rounded-xl px-2 py-3 text-left transition ${
                          active ? "bg-primary-soft/70" : "hover:bg-bg"
                        }`}
                      >
                        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-soft text-primary">
                          <MessageSquare className="size-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-navy">{topic.title}</p>
                          <p className="truncate text-xs text-muted">
                            {topic.summary || "No messages yet — tap to start."}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-0.5 text-muted">
                          <span className="text-[11px] font-medium">{formatTopicDate(topic.updated_at, t)}</span>
                          <ChevronRight className="size-3.5 text-primary" aria-hidden="true" />
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        {/* Right column: Saved topic conversation */}
        <section
          aria-label="Topic conversation"
          className={`flex min-h-[540px] flex-col rounded-[22px] border border-line bg-white shadow-[0_1px_3px_rgba(16,35,55,0.03)] ${
            showDetailOnMobile ? "flex" : "hidden lg:flex"
          }`}
        >
          {!selectedId ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <span className="grid size-12 place-items-center rounded-full bg-primary-soft text-primary">
                <MessageSquare className="size-5" aria-hidden="true" />
              </span>
              <h2 className="mt-3 text-base font-bold text-navy">Pick a topic or start a new one</h2>
              <p className="mt-1 max-w-sm text-sm text-muted">
                Every Discuss thread stays saved so you and Helm can think through a project, decision, or life area over time.
              </p>
            </div>
          ) : (
            <>
              {/* Topic header */}
              <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    aria-label="Back to topics"
                    className="grid size-9 shrink-0 place-items-center rounded-full border border-line bg-white text-navy hover:bg-bg lg:hidden"
                  >
                    <ArrowLeft className="size-4" aria-hidden="true" />
                  </button>
                  <div className="min-w-0">
                    <h2 className="truncate text-lg font-bold text-navy">
                      {activeTopic?.title ?? "Loading…"}
                    </h2>
                    <p className="text-xs text-muted">Discuss · Saved topic</p>
                  </div>
                </div>
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    aria-label="Delete topic"
                    className="grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-bg hover:text-[var(--danger)]"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleDeleteTopic()}
                      className="h-8 rounded-full bg-[var(--danger)] px-3 text-xs font-semibold text-white"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="h-8 rounded-full border border-line px-2.5 text-xs text-muted"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>

              {/* Conversation body */}
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 md:p-5">
                <div className="rounded-2xl border border-[#D4E4F7] bg-[#EDF4FC] px-4 py-3">
                  <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-primary">
                    Saved conversation
                  </p>
                  <p className="mt-0.5 text-sm text-muted">This thread stays with this topic.</p>
                </div>

                {loadingThread ? (
                  <p className="text-sm text-muted">Loading thread…</p>
                ) : (
                  <>
                    {messages.map((m) =>
                      m.role === "user" ? (
                        <div key={m.id} className="flex justify-end">
                          <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-[20px] bg-primary px-4 py-2.5 text-sm leading-relaxed text-white">
                            {m.body}
                          </p>
                        </div>
                      ) : (
                        <div key={m.id} className="flex items-start gap-2.5">
                          <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-primary text-white">
                            <HelmCompass className="size-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-primary">Helm</p>
                            <p className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-navy">
                              {m.body}
                            </p>
                          </div>
                        </div>
                      ),
                    )}
                  </>
                )}

                {sending && (
                  <div role="status" className="text-xs text-muted">
                    <HelmWorkingLabel label="Helm is thinking…" />
                  </div>
                )}

                {linkedProject && (
                  <Link
                    href={`/projects/${linkedProject.id}`}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-white px-4 py-3 shadow-[0_1px_2px_rgba(16,35,55,0.03)] hover:border-primary/40"
                  >
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-primary">
                        Related project
                      </p>
                      <p className="mt-0.5 truncate text-sm font-bold text-navy">{linkedProject.title}</p>
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  </Link>
                )}

                <div ref={endRef} />
              </div>

              {/* Composer */}
              <VoiceProblem voice={voice} className="mx-3 mb-2" />
              <form
                onSubmit={(e) => void handleSend(e)}
                className="flex items-center gap-2 border-t border-line p-3"
              >
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  disabled={sending}
                  aria-label="Message this topic"
                  placeholder="Write to Helm about this topic…"
                  className="h-11 min-w-0 flex-1 rounded-full border border-line bg-bg px-4 text-base text-navy outline-none focus:border-primary focus:bg-white md:text-sm"
                />
                <MicButton label="your message" voice={voice} />
                <button
                  type="submit"
                  disabled={!draft.trim() || sending}
                  aria-label="Send message"
                  className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-white hover:bg-[var(--primary-hover)] disabled:opacity-35"
                >
                  <ArrowUp className="size-4" aria-hidden="true" />
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
