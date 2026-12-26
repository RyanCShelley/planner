"use client";

// PR B: Claude Duet–inspired Companion workspace — Pilot (day-to-day) & Navigator (strategy) + Channels.

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Compass,
  Hash,
  Pin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { AskChat } from "@/components/ask-helm";
import { HelmCompass } from "@/components/brand/helm-compass";
import { MicButton, VoiceProblem } from "@/components/mic-button";
import { MenuButton } from "@/components/nav";
import { HelmWorkingLabel } from "@/components/ui/helm-working";
import {
  CHANNEL_STARTERS,
  COMPANIONS,
  companionOf,
  filterChannels,
  type CompanionRole,
} from "@/lib/companion";
import { useAreas, useItems, useProjects } from "@/lib/data";
import { today } from "@/lib/dates";
import {
  createDiscussTopic,
  deleteDiscussTopic,
  fetchDiscussTopic,
  fetchDiscussTopics,
  formatTopicDate,
  sendDiscussMessage,
  updateDiscussTopic,
  type DiscussMessage,
  type DiscussTopic,
} from "@/lib/discuss";
import { useHelmChat } from "@/lib/helm-chat";
import { isListed, withoutNested } from "@/lib/tasks-view";
import { useMediaQuery } from "@/lib/use-media-query";
import { useUnfinished } from "@/lib/unfinished";
import { useVoice } from "@/lib/use-voice";

type ActiveStage = { kind: "today" } | { kind: "channel"; id: string };

function CompanionIcon({ role, className = "size-4" }: { role: CompanionRole; className?: string }) {
  return role === "pilot" ? (
    <HelmCompass className={className} />
  ) : (
    <Compass className={className} aria-hidden="true" />
  );
}

export default function CompanionPage() {
  const t = today();
  const desktop = useMediaQuery("(min-width: 1024px)", null);
  const { items } = useItems();
  const { projects } = useProjects();
  const { areas } = useAreas();
  const { proposals } = useHelmChat();

  const [channels, setChannels] = useState<DiscussTopic[]>([]);
  const [loadingChannels, setLoadingChannels] = useState(true);
  const [stage, setStage] = useState<ActiveStage | null>(null);
  const [initialized, setInitialized] = useState(false);

  const [roleFilter, setRoleFilter] = useState<"all" | CompanionRole>("all");
  const [query, setQuery] = useState("");

  // Active channel state
  const [activeChannel, setActiveChannel] = useState<DiscussTopic | null>(null);
  const [messages, setMessages] = useState<DiscussMessage[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [draft, setDraft] = useState("");
  const voice = useVoice({
    place: `chat:${activeChannel?.id ?? ""}`,
    active: activeChannel !== null,
    onText: (spoken) => setDraft((cur) => (cur ? `${cur} ${spoken}` : spoken)),
  });
  useUnfinished(!!draft.trim());
  const [sending, setSending] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  // Create channel dialog state
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newCompanion, setNewCompanion] = useState<CompanionRole>("navigator");
  const [newProjectId, setNewProjectId] = useState("");
  const [newAreaId, setNewAreaId] = useState("");
  const [savingChannel, setSavingChannel] = useState(false);

  // Live day glance counts for Today's Helm header
  const glance = useMemo(() => {
    const listed = withoutNested(items.filter(isListed));
    const dueToday = listed.filter((i) => !i.work && i.due_date === t).length;
    const late = listed.filter((i) => !i.work && Boolean(i.due_date) && i.due_date! < t).length;
    const activeProjects = projects.filter((p) => p.status === "active").length;
    const pendingApprovals = proposals.filter((p) => p.status === "pending").length;
    return { dueToday, late, activeProjects, pendingApprovals };
  }, [items, projects, proposals, t]);

  useEffect(() => {
    let live = true;
    fetchDiscussTopics()
      .then((list) => {
        if (!live) return;
        setChannels(list);
        setLoadingChannels(false);
        const params = new URLSearchParams(window.location.search);
        const ch = params.get("channel") || params.get("topic");
        if (ch && list.some((x) => x.id === ch)) {
          setStage({ kind: "channel", id: ch });
        }
      })
      .catch(() => live && setLoadingChannels(false));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (desktop === null || initialized) return;
    const params = new URLSearchParams(window.location.search);
    const ch = params.get("channel") || params.get("topic");
    if (ch) {
      setStage({ kind: "channel", id: ch });
    } else if (desktop) {
      setStage({ kind: "today" });
    } else {
      setStage(null);
    }
    setInitialized(true);
  }, [desktop, initialized]);

  const activeChannelId = stage?.kind === "channel" ? stage.id : null;

  useEffect(() => {
    if (!activeChannelId) {
      setActiveChannel(null);
      setMessages([]);
      setConfirmDelete(false);
      return;
    }
    let live = true;
    setLoadingThread(true);
    setConfirmDelete(false);
    fetchDiscussTopic(activeChannelId)
      .then(({ topic, messages: msgs }) => {
        if (!live) return;
        setActiveChannel(topic);
        setMessages(msgs);
        setLoadingThread(false);
      })
      .catch(() => live && setLoadingThread(false));
    return () => {
      live = false;
    };
  }, [activeChannelId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, sending]);

  const visibleChannels = useMemo(
    () => filterChannels(channels, roleFilter, query),
    [channels, roleFilter, query],
  );

  const activeCompanion: CompanionRole = activeChannel ? companionOf(activeChannel) : "navigator";
  const activeMeta = COMPANIONS[activeCompanion];

  const linkedProject = useMemo(
    () => (activeChannel?.project_id ? projects.find((p) => p.id === activeChannel.project_id) ?? null : null),
    [activeChannel?.project_id, projects],
  );
  const linkedArea = useMemo(
    () => (activeChannel?.area_id ? areas.find((a) => a.id === activeChannel.area_id) ?? null : null),
    [activeChannel?.area_id, areas],
  );

  function openNewChannel(presetCompanion: CompanionRole = "navigator", presetTitle = "") {
    setNewCompanion(presetCompanion);
    setNewTitle(presetTitle);
    setNewProjectId("");
    setNewAreaId("");
    setCreating(true);
  }

  async function handleCreateChannel(e: React.FormEvent) {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title || savingChannel) return;
    setSavingChannel(true);
    try {
      const created = await createDiscussTopic({
        title,
        companion: newCompanion,
        project_id: newProjectId || null,
        area_id: newAreaId || null,
      });
      setChannels((cur) => [created, ...cur]);
      setCreating(false);
      setNewTitle("");
      setNewProjectId("");
      setNewAreaId("");
      setStage({ kind: "channel", id: created.id });
    } finally {
      setSavingChannel(false);
    }
  }

  async function handleSwitchCompanion(next: CompanionRole) {
    if (!activeChannel || companionOf(activeChannel) === next) return;
    const prev = activeChannel;
    const optimistic = { ...activeChannel, companion: next };
    setActiveChannel(optimistic);
    setChannels((cur) => cur.map((c) => (c.id === optimistic.id ? optimistic : c)));
    try {
      const updated = await updateDiscussTopic(activeChannel.id, { companion: next });
      setActiveChannel(updated);
      setChannels((cur) => cur.map((c) => (c.id === updated.id ? updated : c)));
    } catch {
      setActiveChannel(prev);
      setChannels((cur) => cur.map((c) => (c.id === prev.id ? prev : c)));
    }
  }

  async function handleTogglePin() {
    if (!activeChannel) return;
    const nextPinned = !activeChannel.pinned;
    const prev = activeChannel;
    const optimistic = { ...activeChannel, pinned: nextPinned };
    setActiveChannel(optimistic);
    setChannels((cur) => cur.map((c) => (c.id === optimistic.id ? optimistic : c)));
    try {
      const updated = await updateDiscussTopic(activeChannel.id, { pinned: nextPinned });
      setActiveChannel(updated);
      setChannels((cur) => cur.map((c) => (c.id === updated.id ? updated : c)));
    } catch {
      setActiveChannel(prev);
      setChannels((cur) => cur.map((c) => (c.id === prev.id ? prev : c)));
    }
  }

  async function handleSend(textOverride?: string) {
    const body = (textOverride ?? draft).trim();
    if (!activeChannel || !body || sending) return;
    if (!textOverride) setDraft("");
    setSending(true);
    const optimistic: DiscussMessage = {
      id: `pending-${Date.now()}`,
      topic_id: activeChannel.id,
      role: "user",
      body,
      created_at: new Date().toISOString(),
    };
    setMessages((cur) => [...cur, optimistic]);
    try {
      const res = await sendDiscussMessage(activeChannel.id, body, activeCompanion);
      setMessages((cur) => [...cur.filter((m) => m.id !== optimistic.id), res.user_message, res.assistant_message]);
      setActiveChannel(res.topic);
      setChannels((cur) => [res.topic, ...cur.filter((c) => c.id !== res.topic.id)]);
    } catch {
      setMessages((cur) => cur.filter((m) => m.id !== optimistic.id));
      if (!textOverride) setDraft(body);
    } finally {
      setSending(false);
    }
  }

  async function handleDeleteChannel() {
    if (!activeChannel) return;
    const id = activeChannel.id;
    await deleteDiscussTopic(id);
    setChannels((cur) => cur.filter((c) => c.id !== id));
    setStage(desktop ? { kind: "today" } : null);
  }

  const effectiveStage: ActiveStage | null = stage ?? (desktop ? { kind: "today" } : null);
  const showSidebar = desktop || !effectiveStage;
  const showStage = desktop || Boolean(effectiveStage);

  return (
    <div className="mx-auto max-w-6xl">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[308px_minmax(0,1fr)]">
        {/* ================= LEFT RAIL / IPHONE CHANNELS HOME ================= */}
        {showSidebar && (
          <aside aria-label="Companion channels" className="min-w-0 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <MenuButton />
                <div className="min-w-0">
                  <h1 className="truncate text-[24px] font-bold leading-tight tracking-[-0.02em] text-navy">
                    Pilot &amp; Navigator
                  </h1>
                  <p className="text-xs text-muted">Day-to-day helm &amp; strategy channels</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openNewChannel("navigator")}
                aria-label="New channel"
                className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-primary px-3.5 text-xs font-semibold text-white shadow-[0_2px_8px_rgba(23,101,192,0.22)] hover:bg-[var(--primary-hover)]"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                New
              </button>
            </div>

            {/* Companion Quick Entry Cards (Pilot = Today's Helm, Navigator = Strategy) */}
            <div className="grid grid-cols-2 gap-2.5" role="region" aria-label="Companions">
              <button
                type="button"
                onClick={() => setStage({ kind: "today" })}
                aria-pressed={effectiveStage?.kind === "today"}
                className={`flex flex-col justify-between rounded-[18px] border p-3 text-left transition ${
                  effectiveStage?.kind === "today"
                    ? "border-primary bg-primary-soft/75 shadow-[0_0_0_1px_var(--primary)]"
                    : "border-line bg-white hover:border-primary/40 shadow-[0_1px_2px_rgba(16,35,55,0.03)]"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span
                    className="grid size-8 shrink-0 place-items-center rounded-full text-white"
                    style={{ backgroundColor: COMPANIONS.pilot.color }}
                  >
                    <HelmCompass className="size-4" />
                  </span>
                  {glance.pendingApprovals > 0 && (
                    <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-white">
                      {glance.pendingApprovals}
                    </span>
                  )}
                </div>
                <div className="mt-2.5">
                  <p className="text-[13px] font-bold text-navy">Pilot</p>
                  <p className="text-[11px] leading-snug text-muted">Today&apos;s Helm</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  const firstNav = channels.find((c) => companionOf(c) === "navigator");
                  if (firstNav) setStage({ kind: "channel", id: firstNav.id });
                  else openNewChannel("navigator", "Q1 Strategy");
                }}
                aria-pressed={effectiveStage?.kind === "channel" && activeCompanion === "navigator"}
                className={`flex flex-col justify-between rounded-[18px] border p-3 text-left transition ${
                  effectiveStage?.kind === "channel" && activeCompanion === "navigator"
                    ? "border-[#34526E] bg-[#E9EFF5] shadow-[0_0_0_1px_#34526E]"
                    : "border-line bg-white hover:border-[#34526E]/40 shadow-[0_1px_2px_rgba(16,35,55,0.03)]"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span
                    className="grid size-8 shrink-0 place-items-center rounded-full text-white"
                    style={{ backgroundColor: COMPANIONS.navigator.color }}
                  >
                    <Compass className="size-4" aria-hidden="true" />
                  </span>
                  <span className="text-[11px] font-semibold tabular-nums text-muted">
                    {channels.filter((c) => companionOf(c) === "navigator").length}
                  </span>
                </div>
                <div className="mt-2.5">
                  <p className="text-[13px] font-bold text-navy">Navigator</p>
                  <p className="text-[11px] leading-snug text-muted">Strategy &amp; outcomes</p>
                </div>
              </button>
            </div>

            {/* Search & Companion Filter */}
            <div className="space-y-2">
              <label className="relative block">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search channels"
                  aria-label="Search channels"
                  className="h-10 w-full rounded-full border border-line bg-white pl-10 pr-8 text-sm text-navy outline-none focus:border-primary"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Clear channel search"
                    className="absolute right-2.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full text-muted hover:text-navy"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                )}
              </label>

              <div className="flex items-center gap-1.5" role="group" aria-label="Filter channels by companion">
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "pilot", label: "Pilot" },
                    { id: "navigator", label: "Navigator" },
                  ] as const
                ).map((opt) => {
                  const active = roleFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setRoleFilter(opt.id)}
                      aria-pressed={active}
                      className={`h-8 flex-1 rounded-full text-xs font-semibold transition ${
                        active
                          ? "bg-navy text-white"
                          : "border border-line bg-white text-muted hover:text-navy"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Channels list */}
            <section aria-labelledby="channels-heading" className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h2 id="channels-heading" className="text-xs font-bold uppercase tracking-[0.08em] text-muted">
                  Channels
                </h2>
                <button
                  type="button"
                  onClick={() => openNewChannel(roleFilter === "pilot" ? "pilot" : "navigator")}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  New channel
                </button>
              </div>

              {loadingChannels ? (
                <div className="rounded-[18px] border border-line bg-white p-4 text-center text-xs text-muted">
                  Loading channels…
                </div>
              ) : visibleChannels.length === 0 ? (
                <div className="rounded-[18px] border border-line bg-white p-4 space-y-3">
                  <p className="text-xs text-muted">
                    {query.trim()
                      ? "No channels match that search."
                      : "Keep ongoing threads in Channels—like Strategy, Leadership, or Family rhythms."}
                  </p>
                  {!query.trim() && (
                    <div className="space-y-1.5">
                      {CHANNEL_STARTERS.map((preset) => (
                        <button
                          key={preset.title}
                          type="button"
                          onClick={() => openNewChannel(preset.companion, preset.title)}
                          className="flex w-full items-center justify-between gap-2 rounded-xl border border-line/80 bg-bg/60 px-3 py-2 text-left hover:border-primary/40 hover:bg-primary-soft/40"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-navy"># {preset.title}</p>
                            <p className="truncate text-[11px] text-muted">{preset.hint}</p>
                          </div>
                          <span
                            className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold"
                            style={{
                              backgroundColor: COMPANIONS[preset.companion].softBg,
                              color: COMPANIONS[preset.companion].color,
                            }}
                          >
                            {COMPANIONS[preset.companion].name}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="overflow-hidden rounded-[18px] border border-line bg-white shadow-[0_1px_2px_rgba(16,35,55,0.03)]">
                  <ul className="divide-y divide-line/80">
                    {visibleChannels.map((ch) => {
                      const role = companionOf(ch);
                      const meta = COMPANIONS[role];
                      const active = effectiveStage?.kind === "channel" && effectiveStage.id === ch.id;
                      const proj = ch.project_id ? projects.find((p) => p.id === ch.project_id) : null;
                      return (
                        <li key={ch.id} className={`transition ${active ? "bg-primary-soft/75" : "hover:bg-bg/70"}`}>
                          <button
                            type="button"
                            onClick={() => setStage({ kind: "channel", id: ch.id })}
                            aria-current={active ? "true" : undefined}
                            className="flex min-h-14 w-full min-w-0 items-center gap-3 px-3.5 py-2.5 text-left"
                          >
                            <span
                              className="grid size-8 shrink-0 place-items-center rounded-xl text-white"
                              style={{ backgroundColor: meta.color }}
                            >
                              <Hash className="size-4" aria-hidden="true" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="flex min-w-0 items-center gap-1 truncate text-sm font-semibold text-navy">
                                  {ch.pinned && <Pin className="size-3 shrink-0 text-area-amber" aria-label="Pinned" />}
                                  <span className="truncate">{ch.title}</span>
                                </span>
                                <span className="shrink-0 text-[11px] text-muted">
                                  {formatTopicDate(ch.updated_at, t)}
                                </span>
                              </div>
                              <div className="mt-0.5 flex items-center gap-1.5">
                                <span
                                  className="shrink-0 rounded-full px-1.5 py-0.2 text-[10px] font-bold"
                                  style={{ backgroundColor: meta.softBg, color: meta.color }}
                                >
                                  {meta.name}
                                </span>
                                <span className="min-w-0 truncate text-xs text-muted">
                                  {ch.summary || (proj ? proj.title : meta.roleLabel)}
                                </span>
                              </div>
                            </div>
                            <ChevronRight className="size-4 shrink-0 text-muted/60 lg:hidden" aria-hidden="true" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </section>
          </aside>
        )}

        {/* ================= RIGHT CONVERSATION STAGE ================= */}
        {showStage && effectiveStage && (
          <div className="min-w-0 space-y-3">
            {!desktop && (
              <div className="flex items-center gap-2">
                <MenuButton />
                <button
                  type="button"
                  onClick={() => setStage(null)}
                  className="inline-flex h-9 items-center gap-1 rounded-full border border-line bg-white px-3 text-xs font-semibold text-primary hover:bg-primary-soft"
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  Channels
                </button>
                <span className="text-xs font-bold uppercase tracking-[0.08em] text-muted">
                  Pilot &amp; Navigator
                </span>
              </div>
            )}
          <section
            aria-label={effectiveStage.kind === "today" ? "Today's Helm with Pilot" : activeChannel ? `Channel ${activeChannel.title}` : "Channel"}
            className="flex min-h-[calc(100dvh-9.5rem)] min-w-0 flex-col overflow-hidden rounded-[22px] border border-line bg-white shadow-[0_1px_4px_rgba(16,35,55,0.04)] lg:h-[calc(100dvh-7.5rem)] lg:min-h-0"
          >
            {effectiveStage.kind === "today" ? (
              <>
                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3.5 md:px-5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="grid size-9 shrink-0 place-items-center rounded-full text-white"
                      style={{ backgroundColor: COMPANIONS.pilot.color }}
                    >
                      <HelmCompass className="size-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h2 className="truncate text-[17px] font-bold text-navy">Today&apos;s Helm</h2>
                        <span
                          className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold"
                          style={{ backgroundColor: COMPANIONS.pilot.softBg, color: COMPANIONS.pilot.color }}
                        >
                          Pilot · Day-to-day
                        </span>
                      </div>
                      <p className="truncate text-xs text-muted">
                        Live tasks, Undo edits, Voice capture &amp; Approvals
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                    <span className="rounded-full bg-primary-soft px-2.5 py-1 text-primary">
                      {glance.dueToday} due today
                    </span>
                    {glance.late > 0 && (
                      <span className="rounded-full bg-danger/10 px-2.5 py-1 text-danger">
                        {glance.late} late
                      </span>
                    )}
                    <span className="hidden rounded-full bg-surface-muted px-2.5 py-1 text-muted sm:inline-block">
                      {glance.activeProjects} active projects
                    </span>
                  </div>
                </header>
                <div className="flex min-h-0 flex-1 flex-col bg-bg/40">
                  <AskChat />
                </div>
              </>
            ) : (
              <>
                {/* Channel Header with interactive Pilot <-> Navigator switcher */}
                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3.5 md:px-5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="grid size-9 shrink-0 place-items-center rounded-xl text-white"
                      style={{ backgroundColor: activeMeta.color }}
                    >
                      <Hash className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="truncate text-[17px] font-bold text-navy">
                        {activeChannel?.title ?? "Loading channel…"}
                      </h2>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                        <span>{activeMeta.name} · {activeMeta.roleLabel}</span>
                        {linkedProject && (
                          <Link
                            href={`/projects/${linkedProject.id}`}
                            className="font-semibold text-primary hover:underline"
                          >
                            · {linkedProject.title}
                          </Link>
                        )}
                        {linkedArea && <span>· {linkedArea.name}</span>}
                      </div>
                    </div>
                  </div>

                  {activeChannel && (
                    <div className="flex items-center gap-2">
                      {/* Switch between Pilot (day-to-day) and Navigator (strategy) inside any channel */}
                      <div
                        role="group"
                        aria-label="Channel companion"
                        className="inline-flex rounded-full border border-line bg-bg p-0.5"
                      >
                        {(["pilot", "navigator"] as const).map((role) => {
                          const selected = activeCompanion === role;
                          const m = COMPANIONS[role];
                          return (
                            <button
                              key={role}
                              type="button"
                              onClick={() => void handleSwitchCompanion(role)}
                              aria-pressed={selected}
                              className={`inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs font-semibold transition ${
                                selected ? "text-white shadow-xs" : "text-muted hover:text-navy"
                              }`}
                              style={selected ? { backgroundColor: m.color } : undefined}
                            >
                              <CompanionIcon role={role} className="size-3.5" />
                              {m.name}
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleTogglePin()}
                        aria-label={activeChannel.pinned ? "Unpin channel" : "Pin channel"}
                        aria-pressed={Boolean(activeChannel.pinned)}
                        className={`grid size-8 place-items-center rounded-full border transition ${
                          activeChannel.pinned
                            ? "border-area-amber/40 bg-area-amber/10 text-area-amber"
                            : "border-line bg-white text-muted hover:text-navy"
                        }`}
                      >
                        <Pin className="size-3.5" aria-hidden="true" />
                      </button>

                      {confirmDelete ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDeleteChannel()}
                            className="h-8 rounded-full bg-danger px-2.5 text-xs font-semibold text-white"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(false)}
                            className="h-8 rounded-full border border-line bg-white px-2.5 text-xs font-semibold text-muted"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(true)}
                          aria-label="Delete channel"
                          className="grid size-8 place-items-center rounded-full border border-line bg-white text-muted hover:border-danger/40 hover:text-danger"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  )}
                </header>

                {/* Messages Area */}
                <div className="min-h-0 flex-1 overflow-y-auto bg-bg/35 px-4 py-5 md:px-6">
                  {loadingThread ? (
                    <p className="py-12 text-center text-sm text-muted">Opening channel…</p>
                  ) : messages.length === 0 ? (
                    <div className="mx-auto flex max-w-lg flex-col items-center py-8 text-center">
                      <span
                        className="grid size-12 place-items-center rounded-2xl text-white shadow-sm"
                        style={{ backgroundColor: activeMeta.color }}
                      >
                        <CompanionIcon role={activeCompanion} className="size-6" />
                      </span>
                      <p
                        className="mt-3 text-[11px] font-bold uppercase tracking-[0.1em]"
                        style={{ color: activeMeta.color }}
                      >
                        {activeMeta.name} · {activeMeta.roleLabel}
                      </p>
                      <h3 className="mt-1 text-xl font-bold tracking-[-0.02em] text-navy">
                        {activeMeta.greeting}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-muted">{activeMeta.description}</p>
                      <div className="mt-5 grid w-full gap-2 text-left">
                        {activeMeta.starters.map((prompt) => (
                          <button
                            key={prompt}
                            type="button"
                            disabled={sending}
                            onClick={() => void handleSend(prompt)}
                            className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-white px-4 py-3 text-sm font-medium text-navy shadow-[0_1px_2px_rgba(16,35,55,0.03)] transition hover:border-primary/40 hover:bg-primary-soft/30"
                          >
                            <span>{prompt}</span>
                            <Sparkles className="size-4 shrink-0 text-muted" aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="mx-auto max-w-2xl space-y-4">
                      {messages.map((m) =>
                        m.role === "user" ? (
                          <div key={m.id} className="flex justify-end">
                            <div
                              className="max-w-[84%] whitespace-pre-wrap break-words rounded-[20px] px-4 py-2.5 text-sm leading-relaxed text-white"
                              style={{ backgroundColor: activeMeta.color }}
                            >
                              {m.body}
                            </div>
                          </div>
                        ) : (
                          <div key={m.id} className="flex items-start gap-3">
                            <span
                              className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full text-white"
                              style={{ backgroundColor: activeMeta.color }}
                            >
                              <CompanionIcon role={activeCompanion} className="size-4" />
                            </span>
                            <div className="min-w-0 flex-1 rounded-[20px] border border-line bg-white px-4 py-3 shadow-[0_1px_2px_rgba(16,35,55,0.03)]">
                              <p
                                className="text-[10px] font-bold uppercase tracking-[0.08em]"
                                style={{ color: activeMeta.color }}
                              >
                                {activeMeta.name}
                              </p>
                              <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-navy">
                                {m.body}
                              </p>
                            </div>
                          </div>
                        ),
                      )}
                      {sending && (
                        <div role="status" className="pl-11 text-xs text-muted">
                          <HelmWorkingLabel label={`${activeMeta.name} is thinking…`} />
                        </div>
                      )}
                      <div ref={endRef} />
                    </div>
                  )}
                </div>

                {/* Channel Composer */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSend();
                  }}
                  className="shrink-0 border-t border-line bg-white px-3 py-3 md:px-5"
                >
                  <VoiceProblem voice={voice} className="mx-auto mb-2 max-w-2xl" />
                  <div className="mx-auto flex max-w-2xl items-center gap-1.5 rounded-full border border-line bg-bg/50 pl-2 pr-2 py-1.5 focus-within:border-primary focus-within:bg-white">
                    <MicButton label={`your message to ${activeMeta.name}`} voice={voice} />
                    <input
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder={`Message ${activeMeta.name} in #${activeChannel?.title ?? "channel"}…`}
                      aria-label={`Message ${activeMeta.name}`}
                      disabled={sending || !activeChannel}
                      className="h-9 min-w-0 flex-1 bg-transparent px-1.5 text-base text-navy outline-none placeholder:text-muted md:text-sm"
                    />
                    <button
                      type="submit"
                      disabled={!draft.trim() || sending || !activeChannel}
                      aria-label="Send message"
                      className="grid size-9 shrink-0 place-items-center rounded-full text-white transition disabled:opacity-40"
                      style={{ backgroundColor: activeMeta.color }}
                    >
                      <ArrowUp className="size-[18px]" strokeWidth={2.5} aria-hidden="true" />
                    </button>
                  </div>
                </form>
              </>
            )}
          </section>
          </div>
        )}
      </div>

      {/* ================= NEW CHANNEL MODAL ================= */}
      {creating && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-navy/40 p-0 sm:items-center sm:p-4"
          onClick={() => setCreating(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-channel-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl sm:pb-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="new-channel-title" className="text-lg font-bold text-navy">
                New channel
              </h2>
              <button
                type="button"
                onClick={() => setCreating(false)}
                aria-label="Close"
                className="grid size-9 place-items-center rounded-full text-muted hover:bg-surface-muted"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleCreateChannel} className="mt-4 space-y-4">
              <div>
                <label htmlFor="channel-name" className="block text-xs font-bold uppercase tracking-[0.06em] text-muted">
                  Channel name
                </label>
                <input
                  id="channel-name"
                  autoFocus
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  maxLength={140}
                  placeholder="e.g. Q1 Strategy, Leadership, Family rhythms"
                  className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 text-sm text-navy outline-none focus:border-primary"
                />
              </div>

              <div>
                <p className="text-xs font-bold uppercase tracking-[0.06em] text-muted">Companion</p>
                <div className="mt-1.5 grid grid-cols-2 gap-2.5">
                  {(["pilot", "navigator"] as const).map((role) => {
                    const m = COMPANIONS[role];
                    const selected = newCompanion === role;
                    return (
                      <button
                        key={role}
                        type="button"
                        onClick={() => setNewCompanion(role)}
                        aria-pressed={selected}
                        className="rounded-2xl border p-3 text-left transition"
                        style={
                          selected
                            ? { borderColor: m.color, backgroundColor: m.softBg }
                            : { borderColor: "var(--line)", backgroundColor: "#fff" }
                        }
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="grid size-7 shrink-0 place-items-center rounded-full text-white"
                            style={{ backgroundColor: m.color }}
                          >
                            <CompanionIcon role={role} className="size-3.5" />
                          </span>
                          <span className="text-sm font-bold text-navy">{m.name}</span>
                        </div>
                        <p className="mt-1.5 text-[11px] leading-snug text-muted">{m.tagline}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="block text-xs font-bold uppercase tracking-[0.06em] text-muted">
                    Link project (optional)
                  </span>
                  <select
                    value={newProjectId}
                    onChange={(e) => setNewProjectId(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-navy outline-none focus:border-primary"
                  >
                    <option value="">None</option>
                    {projects
                      .filter((p) => p.status === "active")
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                  </select>
                </label>

                <label className="block">
                  <span className="block text-xs font-bold uppercase tracking-[0.06em] text-muted">
                    Life area (optional)
                  </span>
                  <select
                    value={newAreaId}
                    onChange={(e) => setNewAreaId(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-navy outline-none focus:border-primary"
                  >
                    <option value="">None</option>
                    {areas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCreating(false)}
                  className="h-10 rounded-full border border-line px-4 text-sm font-semibold text-muted hover:text-navy"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!newTitle.trim() || savingChannel}
                  className="h-10 rounded-full bg-primary px-5 text-sm font-semibold text-white disabled:opacity-40"
                >
                  {savingChannel ? "Creating…" : "Create channel"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
