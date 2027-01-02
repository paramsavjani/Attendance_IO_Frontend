import { useMemo, useState } from "react";
import { Check, Clock, Plus, Trash2, CalendarClock } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { Subject, TimetableSlot } from "@/types/attendance";
import {
  DEFAULT_FALLBACK_LECTURE_SLOTS,
  WEEKDAY_LABELS,
  detectFreeSlots,
  formatDuration,
  formatMinutes12h,
  type FreeSlotTask,
  type FreeSlotsPlannerState,
  type LectureSlotTime,
} from "@/lib/academicPlanner";

interface FreeSlotsTabProps {
  subjects: Subject[];
  timetable: TimetableSlot[];
  labTimetable: TimetableSlot[];
  tutorialTimetable: TimetableSlot[];
  lectureSlots: LectureSlotTime[];
  value: FreeSlotsPlannerState;
  onChange: (next: FreeSlotsPlannerState) => void;
}

export function FreeSlotsTab({
  subjects,
  timetable,
  labTimetable,
  tutorialTimetable,
  lectureSlots,
  value,
  onChange,
}: FreeSlotsTabProps) {
  const [activeDay, setActiveDay] = useState<number>(() => {
    const dow = new Date().getDay();
    return dow >= 1 && dow <= 5 ? dow - 1 : 0;
  });
  const [draftBySlot, setDraftBySlot] = useState<Record<string, string>>({});

  const effectiveLectureSlots =
    lectureSlots.length > 0 ? lectureSlots : [...DEFAULT_FALLBACK_LECTURE_SLOTS];

  const detection = useMemo(
    () =>
      detectFreeSlots({
        day: activeDay,
        timetable,
        labTimetable,
        tutorialTimetable,
        lectureSlots: effectiveLectureSlots,
        dayStart: value.dayStart,
        dayEnd: value.dayEnd,
        minGapMinutes: value.minGapMinutes,
      }),
    [
      activeDay,
      timetable,
      labTimetable,
      tutorialTimetable,
      effectiveLectureSlots,
      value.dayStart,
      value.dayEnd,
      value.minGapMinutes,
    ],
  );

  const subjectById = useMemo(() => {
    const map = new Map<string, Subject>();
    for (const s of subjects) map.set(s.id, s);
    return map;
  }, [subjects]);

  const timelineItems = useMemo(() => {
    const busy = detection.busySlots.map((b) => ({
      kind: "busy" as const,
      startMinutes: b.startMinutes,
      endMinutes: b.endMinutes,
      key: `busy-${b.kind}-${b.subjectId}-${b.startTime}-${b.endTime}`,
      data: b,
    }));
    const free = detection.freeSlots.map((f) => ({
      kind: "free" as const,
      startMinutes: f.startMinutes,
      endMinutes: f.endMinutes,
      key: `free-${f.slotKey}`,
      data: f,
    }));
    return [...busy, ...free].sort(
      (a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes,
    );
  }, [detection.busySlots, detection.freeSlots]);

  const addTask = (slotKey: string) => {
    const title = (draftBySlot[slotKey] ?? "").trim();
    if (!title) return;
    const newTask: FreeSlotTask = {
      id: `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      day: activeDay,
      slotKey,
      title,
      done: false,
      createdAt: new Date().toISOString(),
    };
    onChange({
      ...value,
      tasks: [...value.tasks, newTask],
    });
    setDraftBySlot((prev) => ({ ...prev, [slotKey]: "" }));
  };

  const toggleTask = (taskId: string) => {
    onChange({
      ...value,
      tasks: value.tasks.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t)),
    });
  };

  const deleteTask = (taskId: string) => {
    onChange({
      ...value,
      tasks: value.tasks.filter((t) => t.id !== taskId),
    });
  };

  const dayTaskCount = (dayIdx: number) =>
    value.tasks.filter((t) => t.day === dayIdx && !t.done).length;

  return (
    <div className="space-y-3 pb-4">
      {/* Weekday Picker */}
      <div className="grid grid-cols-5 gap-1.5">
        {WEEKDAY_LABELS.map((label, idx) => {
          const pending = dayTaskCount(idx);
          const isActive = activeDay === idx;
          return (
            <button
              key={label}
              type="button"
              onClick={() => setActiveDay(idx)}
              className={cn(
                "glass glass-clear relative rounded-xl border py-2 text-center transition-colors",
                isActive
                  ? "border-primary/60 bg-primary/20 text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span className="block text-xs font-semibold">{label}</span>
              {pending > 0 && (
                <span className="mt-0.5 block text-[10px] tabular-nums text-primary font-medium">
                  {pending} todo
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Window Controls & Summary */}
      <div className="glass glass-clear rounded-2xl border p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-primary" />
            <span className="text-sm font-semibold">
              {formatDuration(detection.totalFreeMinutes)} free
            </span>
          </div>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            {detection.freeSlots.length} gap{detection.freeSlots.length === 1 ? "" : "s"} ·{" "}
            {formatDuration(detection.totalBusyMinutes)} busy
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="mb-0.5 block text-[10px] text-muted-foreground">
              Day Start
            </label>
            <Input
              type="time"
              value={value.dayStart}
              onChange={(e) => onChange({ ...value, dayStart: e.target.value })}
              className="h-8 bg-white/[0.04] border-white/10 text-xs tabular-nums"
            />
          </div>
          <div>
            <label className="mb-0.5 block text-[10px] text-muted-foreground">
              Day End
            </label>
            <Input
              type="time"
              value={value.dayEnd}
              onChange={(e) => onChange({ ...value, dayEnd: e.target.value })}
              className="h-8 bg-white/[0.04] border-white/10 text-xs tabular-nums"
            />
          </div>
          <div>
            <label className="mb-0.5 block text-[10px] text-muted-foreground">
              Min Gap (m)
            </label>
            <Input
              type="number"
              inputMode="numeric"
              min={10}
              max={240}
              step={10}
              value={value.minGapMinutes}
              onChange={(e) => {
                const n = Number(e.target.value);
                onChange({
                  ...value,
                  minGapMinutes: Number.isFinite(n)
                    ? Math.min(240, Math.max(10, Math.round(n)))
                    : 30,
                });
              }}
              className="h-8 bg-white/[0.04] border-white/10 text-xs tabular-nums"
            />
          </div>
        </div>
      </div>

      {/* Mixed Timeline: Busy Classes + Free Gaps with Tasks */}
      <div className="space-y-2">
        {timelineItems.map((item) => {
          if (item.kind === "busy") {
            const busy = item.data;
            const subject = subjectById.get(busy.subjectId);
            return (
              <div
                key={item.key}
                className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 opacity-75"
              >
                <div className="w-16 shrink-0 text-[10px] text-muted-foreground tabular-nums leading-tight">
                  <div>{formatMinutes12h(busy.startMinutes)}</div>
                  <div>{formatMinutes12h(busy.endMinutes)}</div>
                </div>
                <div className="h-6 w-0.5 rounded-full bg-white/20 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium truncate">
                    {subject?.name ?? "Scheduled class"}
                  </p>
                  <p className="text-[10px] text-muted-foreground capitalize">
                    {subject?.code ? `${subject.code} · ` : ""}
                    {busy.kind}
                  </p>
                </div>
              </div>
            );
          }

          const slot = item.data;
          const slotTasks = value.tasks.filter(
            (t) => t.day === activeDay && t.slotKey === slot.slotKey,
          );
          const draft = draftBySlot[slot.slotKey] ?? "";

          return (
            <div
              key={item.key}
              className="glass glass-clear rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.04] p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Clock className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                  <span className="text-sm font-semibold tabular-nums truncate">
                    {slot.label}
                  </span>
                </div>
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 shrink-0 tabular-nums">
                  {formatDuration(slot.durationMinutes)}
                </span>
              </div>

              {slotTasks.length > 0 && (
                <ul className="space-y-1.5">
                  {slotTasks.map((task) => (
                    <li
                      key={task.id}
                      className="flex items-center gap-2 rounded-lg bg-black/20 border border-white/[0.06] px-2.5 py-1.5"
                    >
                      <button
                        type="button"
                        onClick={() => toggleTask(task.id)}
                        className={cn(
                          "h-4 w-4 rounded border flex items-center justify-center shrink-0 transition-colors",
                          task.done
                            ? "border-emerald-400 bg-emerald-500/30 text-emerald-300"
                            : "border-white/25 hover:border-primary",
                        )}
                        aria-label={task.done ? `Mark ${task.title} incomplete` : `Complete ${task.title}`}
                      >
                        {task.done && <Check className="h-3 w-3" />}
                      </button>
                      <span
                        className={cn(
                          "flex-1 min-w-0 text-xs break-words",
                          task.done && "line-through text-muted-foreground",
                        )}
                      >
                        {task.title}
                      </span>
                      <button
                        type="button"
                        onClick={() => deleteTask(task.id)}
                        className="p-1 text-muted-foreground hover:text-destructive shrink-0"
                        aria-label={`Delete ${task.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addTask(slot.slotKey);
                }}
                className="flex items-center gap-1.5"
              >
                <Input
                  type="text"
                  value={draft}
                  onChange={(e) =>
                    setDraftBySlot((prev) => ({
                      ...prev,
                      [slot.slotKey]: e.target.value,
                    }))
                  }
                  placeholder="Add task for this free slot..."
                  className="h-8 flex-1 bg-black/20 border-white/10 text-xs"
                />
                <button
                  type="submit"
                  disabled={!draft.trim()}
                  className="glass-btn is-primary h-8 px-2.5 rounded-lg text-primary-foreground inline-flex items-center gap-1 text-xs font-medium disabled:opacity-40 shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </form>
            </div>
          );
        })}

        {timelineItems.length === 0 && (
          <div className="glass glass-clear rounded-2xl border p-6 text-center text-xs text-muted-foreground">
            No free gaps found in this time window. Try widening the day range or lowering the minimum gap.
          </div>
        )}
      </div>
    </div>
  );
}
