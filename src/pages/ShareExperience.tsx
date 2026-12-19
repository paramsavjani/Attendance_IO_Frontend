import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Check, EyeOff, FileText, Link2, Loader2, PenLine, ShieldCheck, Upload, UserRound, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { trackPlacements } from "@/lib/placementsTracking";
import {
  fetchMySubmissions,
  fetchPlacements,
  fetchPlacementCompany,
  fetchSharePrompts,
  PlacementsForbiddenError,
  submitExperience,
  type ExperienceSubmission,
  type ExperienceSubmissionInput,
  type SharePromptCompany,
  type SubmissionFormat,
} from "@/lib/placements";
import { CompanyMark } from "@/components/placements/PlacementPieces";
import { card, EmptyNote, label, PageHeader } from "@/components/placements/PlacementPieces";

const MIN_TEXT = 200;
const MAX_FILE_BYTES = 200 * 1024;
const LINK_RE = /^https:\/\/(docs|drive)\.google\.com\//i;
const OFFER_TYPES = ["Placement", "Internship", "PPO"] as const;
const VERDICTS = ["Selected", "Not selected", "Awaiting result"] as const;
const FORMATS: { id: SubmissionFormat; label: string; Icon: typeof Link2 }[] = [
  { id: "LINK", label: "Docs / Drive link", Icon: Link2 },
  { id: "TEXT", label: "Write it", Icon: PenLine },
  { id: "FILE", label: "Upload file", Icon: Upload },
];
const TEMPLATE = `Rounds: OA → Technical 1 → Technical 2 → HR

OA: platform, time, number and type of questions
Technical 1: what they asked, how it went
...
Tips: what you would do differently`;

const input =
  "h-11 w-full rounded-xl border border-white/[0.08] bg-white/[0.035] px-3.5 text-[14px] text-white outline-none placeholder:text-white/30 focus:border-sky-400/40";

/** Choice chips in one row; the selected one is filled. */
function Choice<T extends string>({ options, value, onChange }: { options: readonly T[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex gap-1.5">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          onClick={() => onChange(o)}
          className={cn(
            "h-9 flex-1 rounded-xl border text-[12.5px] font-medium transition-colors",
            value === o ? "border-white bg-white text-black" : "border-white/[0.08] bg-white/[0.035] text-white/70 active:bg-white/[0.08]",
          )}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

const STATUS: Record<string, { text: string; className: string }> = {
  PENDING: { text: "Being checked", className: "bg-amber-300/10 text-amber-200" },
  PUBLISHED: { text: "Published", className: "bg-emerald-300/10 text-emerald-300" },
  REJECTED: { text: "Not published", className: "bg-white/[0.06] text-white/50" },
};

/**
 * /placements/experiences/share: a student sends in their interview experience as a Google Docs / Drive link,
 * typed text, or a .md / .txt file. It's kept with their name so it can be checked, then published without it.
 */
/** Offer type and result to start from for a company picked from the student's own interviews. */
function presetFor(reason: string | null, kind: string | null) {
  if (reason === "SELECTED") return { offerType: kind === "PPO" ? ("PPO" as const) : ("Placement" as const), verdict: "Selected" as const };
  if (reason === "SHORTLISTED") return { offerType: "Placement" as const, verdict: "Not selected" as const };
  return null;
}

export default function ShareExperience() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const preset = presetFor(params.get("reason"), params.get("kind"));
  const [prompts, setPrompts] = useState<SharePromptCompany[]>([]);
  const [promptsLoaded, setPromptsLoaded] = useState(false);
  /** The picked company from the student's own interviews, or "other" to type any company. */
  const [picked, setPicked] = useState<string | null>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [otherRole, setOtherRole] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [companies, setCompanies] = useState<{ id: string; name: string }[]>([]);
  const [mine, setMine] = useState<ExperienceSubmission[]>([]);
  const [forbidden, setForbidden] = useState(false);

  const [company, setCompany] = useState(params.get("company") ?? "");
  const [role, setRole] = useState("");
  const [offerType, setOfferType] = useState<(typeof OFFER_TYPES)[number]>(preset?.offerType ?? "Placement");
  const [verdict, setVerdict] = useState<(typeof VERDICTS)[number]>(preset?.verdict ?? "Selected");
  const [format, setFormat] = useState<SubmissionFormat>("LINK");
  const [link, setLink] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);

  /** Asked every time: null until the student picks named or anonymous. */
  const [showName, setShowName] = useState<boolean | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<ExperienceSubmission | null>(null);

  useEffect(() => {
    trackPlacements("experience_share_open", { company: params.get("company") ?? undefined, reason: params.get("reason") ?? undefined });
    fetchSharePrompts()
      .then((p) => setPrompts(p?.companies ?? []))
      .catch(() => undefined)
      .finally(() => setPromptsLoaded(true));
    fetchPlacements()
      .then((p) => setCompanies(p.companies.map((c) => ({ id: c.id, name: c.name }))))
      .catch((e) => e instanceof PlacementsForbiddenError && setForbidden(true));
    fetchMySubmissions().then(setMine).catch(() => undefined);
  }, []);

  const pickCompany = (c: SharePromptCompany) => {
    const p = presetFor(c.reason, c.kind);
    setPicked(c.companyId);
    setCompany(c.company);
    setRole("");
    setOtherRole(false);
    if (p) {
      setOfferType(p.offerType);
      setVerdict(p.verdict);
    }
    setError(null);
  };
  const sentNames = new Set(mine.map((m) => m.company.toLowerCase().replace(/[^a-z0-9]/g, "")));
  const notSent = prompts.filter((c) => !c.shared && !sentNames.has(c.company.toLowerCase().replace(/[^a-z0-9]/g, "")));
  const nextUp = notSent.find((c) => c.company !== sent?.company);

  // Start on the company from the link, else the first one not written up yet; "other" when they have none
  useEffect(() => {
    if (!promptsLoaded || picked) return;
    const want = params.get("company")?.toLowerCase();
    const fromLink = want ? prompts.find((c) => c.company.toLowerCase() === want) : undefined;
    const first = fromLink ?? prompts.find((c) => !c.shared);
    if (first) pickCompany(first);
    else setPicked("other");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [promptsLoaded]);

  // Roles the company hired for this season, as one-tap choices
  const companyId = picked && picked !== "other" ? picked : companies.find((c) => c.name.toLowerCase() === company.trim().toLowerCase())?.id;
  useEffect(() => {
    setRoles([]);
    if (!companyId) return;
    let live = true;
    fetchPlacementCompany(companyId)
      .then((c) => live && setRoles([...new Set((c?.roles ?? []).map((r) => r.trim()).filter(Boolean))].slice(0, 8)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [companyId]);

  const pickFile = (f: File | undefined) => {
    setError(null);
    if (!f) return;
    if (!/\.(md|markdown|txt)$/i.test(f.name)) return setError("Upload a .md or .txt file. For Word or PDF, share it as a Google Drive link instead.");
    if (f.size > MAX_FILE_BYTES) return setError("That file is over 200 KB. Share it as a Google Drive link instead.");
    const reader = new FileReader();
    reader.onload = () => setFile({ name: f.name, text: String(reader.result ?? "") });
    reader.onerror = () => setError("Couldn't read that file.");
    reader.readAsText(f);
  };

  const body = format === "TEXT" ? text.trim() : format === "FILE" ? (file?.text.trim() ?? "") : "";
  const problem =
    company.trim().length < 2
      ? "Enter the company name."
      : format === "LINK"
        ? LINK_RE.test(link.trim())
          ? null
          : "Paste a Google Docs or Drive link."
        : format === "FILE" && !file
          ? "Choose a .md or .txt file."
          : body.length < MIN_TEXT
            ? `Write at least ${MIN_TEXT} characters (${body.length} so far).`
            : showName === null
              ? "Choose whether to show your name."
              : null;

  const send = async () => {
    if (problem) return setError(problem);
    setSending(true);
    setError(null);
    const payload: ExperienceSubmissionInput = {
      company: company.trim(),
      role: role.trim() || undefined,
      offerType,
      verdict,
      format,
      ...(format === "LINK" ? { link: link.trim() } : { text: body }),
      ...(format === "FILE" ? { fileName: file?.name } : {}),
      showName: showName === true,
    };
    try {
      const saved = await submitExperience(payload);
      setSent(saved);
      setMine((m) => [saved, ...m]);
      trackPlacements("experience_share_sent", { company: saved.company, format });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't send it.");
    } finally {
      setSending(false);
    }
  };

  const back = () => (window.history.length > 1 ? navigate(-1) : navigate("/placements/experiences", { replace: true }));

  return (
    <div className="flex flex-1 flex-col gap-3.5 pb-8">
      <PageHeader title="Share your experience" subtitle="Help juniors prepare for the same interview" onBack={back} />

      {forbidden ? (
        <EmptyNote>Sharing is only for DAU students. Sign in with your @dau.ac.in account.</EmptyNote>
      ) : sent ? (
        <section className={cn(card, "px-4 py-6 text-center")}>
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-400/15">
            <Check className="h-6 w-6 text-emerald-300" />
          </span>
          <p className="mt-3 text-[17px] font-semibold">Thanks, it&apos;s in</p>
          <p className="mx-auto mt-1 max-w-[280px] text-[13px] leading-snug text-white/55">
            We&apos;ll check your {sent.company} experience and publish it {sent.showName ? "with your name and roll number" : "without your name"}.
          </p>
          <div className="mt-5 flex gap-2">
            <button type="button" onClick={() => navigate("/placements/experiences")} className="h-11 flex-1 rounded-xl border border-white/[0.08] bg-white/[0.035] text-[13.5px] font-medium active:bg-white/[0.08]">
              Read experiences
            </button>
            <button
              type="button"
              onClick={() => {
                setSent(null);
                if (nextUp) pickCompany(nextUp);
                else {
                  setCompany("");
                  setPicked("other");
                }
                setRole("");
                setLink("");
                setText("");
                setFile(null);
                setShowName(null);
              }}
              className="h-11 flex-1 rounded-xl bg-white text-[13.5px] font-semibold text-black active:scale-[0.99]"
            >
              {nextUp ? `Share ${nextUp.company}` : "Share another"}
            </button>
          </div>
        </section>
      ) : (
        <>
          <div className="flex gap-2.5 rounded-2xl border border-sky-300/15 bg-sky-300/[0.06] px-3.5 py-3">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
            <p className="text-[12.5px] leading-snug text-white/70">
              Your name comes with it so we can check it&apos;s genuine. You choose below whether juniors see it.
            </p>
          </div>

          <section className="space-y-2">
            <p className={label}>Interview</p>
            {prompts.length > 0 && (
              <div className={cn(card, "divide-y divide-white/[0.05] overflow-hidden p-0")}>
                {prompts.map((c) => {
                  const done = c.shared || sentNames.has(c.company.toLowerCase().replace(/[^a-z0-9]/g, ""));
                  const on = picked === c.companyId;
                  return (
                    <button
                      key={c.companyId}
                      type="button"
                      onClick={() => pickCompany(c)}
                      className={cn("flex w-full items-center gap-2.5 px-3 py-2.5 text-left", on ? "bg-white/[0.07]" : "active:bg-white/[0.04]")}
                    >
                      <CompanyMark name={c.company} id={c.companyId} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-medium leading-tight">{c.company}</span>
                        <span className={cn("mt-0.5 block text-[11px]", c.reason === "SELECTED" ? "text-emerald-300/80" : "text-white/40")}>
                          {c.reason === "SELECTED" ? (c.kind === "PPO" ? "Your PPO" : "You got the offer") : "You were shortlisted"}
                          {done ? " · already shared" : ""}
                        </span>
                      </span>
                      <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-full border", on ? "border-white bg-white" : "border-white/25")}>
                        {on && <Check className="h-3 w-3 text-black" strokeWidth={3} />}
                      </span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setPicked("other");
                    setCompany("");
                    setRole("");
                    setOtherRole(false);
                  }}
                  className={cn("flex w-full items-center gap-2.5 px-3 py-2.5 text-left", picked === "other" ? "bg-white/[0.07]" : "active:bg-white/[0.04]")}
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-[15px] text-white/60">+</span>
                  <span className="flex-1 text-[13.5px] font-medium text-white/75">Other company</span>
                  <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-full border", picked === "other" ? "border-white bg-white" : "border-white/25")}>
                    {picked === "other" && <Check className="h-3 w-3 text-black" strokeWidth={3} />}
                  </span>
                </button>
              </div>
            )}
            {(prompts.length === 0 || picked === "other") && (
              <>
                <input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Company" list="share-companies" className={input} autoComplete="off" />
                <datalist id="share-companies">
                  {companies.map((c) => (
                    <option key={c.id} value={c.name} />
                  ))}
                </datalist>
              </>
            )}
            {roles.length > 0 && !otherRole ? (
              <div className="flex flex-wrap gap-1.5">
                {roles.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRole(role === r ? "" : r)}
                    className={cn(
                      "h-8 max-w-full truncate rounded-lg border px-2.5 text-[12px] font-medium transition-colors",
                      role === r ? "border-white bg-white text-black" : "border-white/[0.08] bg-white/[0.035] text-white/70 active:bg-white/[0.08]",
                    )}
                  >
                    {r}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setOtherRole(true);
                    setRole("");
                  }}
                  className="h-8 rounded-lg border border-dashed border-white/15 px-2.5 text-[12px] font-medium text-white/55"
                >
                  Other role
                </button>
              </div>
            ) : (
              <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="Role (optional): SDE, Analyst…" className={input} />
            )}
            <Choice options={OFFER_TYPES} value={offerType} onChange={setOfferType} />
            <Choice options={VERDICTS} value={verdict} onChange={setVerdict} />
          </section>

          <section className="space-y-2">
            <p className={label}>Your experience</p>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.08] bg-white/[0.035] p-1">
              {FORMATS.map(({ id, label: text, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setFormat(id);
                    setError(null);
                  }}
                  className={cn(
                    "flex h-9 items-center justify-center gap-1.5 rounded-lg text-[12px] font-medium transition-colors",
                    format === id ? "bg-white/[0.12] text-white" : "text-white/50",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {text}
                </button>
              ))}
            </div>

            {format === "LINK" && (
              <div className="space-y-1.5">
                <input value={link} onChange={(e) => setLink(e.target.value)} inputMode="url" placeholder="https://docs.google.com/document/d/…" className={input} />
                <p className="px-1 text-[11.5px] leading-snug text-white/40">Google Docs or Drive (Word or PDF is fine there). Set sharing to &ldquo;Anyone with the link&rdquo;.</p>
              </div>
            )}

            {format === "TEXT" && (
              <div className="space-y-1.5">
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={TEMPLATE}
                  rows={11}
                  className="w-full resize-y rounded-xl border border-white/[0.08] bg-white/[0.035] px-3.5 py-3 text-[13.5px] leading-relaxed text-white outline-none placeholder:text-white/25 focus:border-sky-400/40"
                />
                <p className={cn("px-1 text-right text-[11px] tabular-nums", text.trim().length >= MIN_TEXT ? "text-white/35" : "text-white/45")}>
                  {text.trim().length < MIN_TEXT ? `${MIN_TEXT - text.trim().length} more characters` : `${text.trim().length} characters`} · Markdown works
                </p>
              </div>
            )}

            {format === "FILE" && (
              <div>
                <input ref={fileRef} type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" className="hidden" onChange={(e) => pickFile(e.target.files?.[0])} />
                {file ? (
                  <div className={cn(card, "flex items-center gap-3 px-3.5 py-3")}>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/[0.06]">
                      <FileText className="h-4 w-4 text-white/70" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium">{file.name}</span>
                      <span className="block text-[11.5px] text-white/45 tabular-nums">{file.text.trim().length} characters</span>
                    </span>
                    <button type="button" aria-label="Remove file" onClick={() => setFile(null)} className="rounded-lg p-1.5 text-white/50 active:bg-white/[0.08]">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="flex w-full flex-col items-center gap-1.5 rounded-2xl border border-dashed border-white/15 bg-white/[0.02] px-4 py-7 active:bg-white/[0.05]"
                  >
                    <Upload className="h-5 w-5 text-white/50" />
                    <span className="text-[13.5px] font-medium">Choose a .md or .txt file</span>
                    <span className="text-[11.5px] text-white/40">Up to 200 KB</span>
                  </button>
                )}
              </div>
            )}
          </section>

          <section className="space-y-2">
            <p className={label}>When it&apos;s published</p>
            <div className={cn(card, "divide-y divide-white/[0.05] overflow-hidden p-0")}>
              {(
                [
                  { value: true, Icon: UserRound, title: "Show my name", note: "Your name and roll number appear on it, so juniors can reach out." },
                  { value: false, Icon: EyeOff, title: "Keep it anonymous", note: "Juniors read it without knowing who wrote it." },
                ] as const
              ).map(({ value, Icon, title, note }) => {
                const on = showName === value;
                return (
                  <button
                    key={title}
                    type="button"
                    onClick={() => {
                      setShowName(value);
                      setError(null);
                    }}
                    className={cn("flex w-full items-center gap-3 px-3 py-3 text-left", on ? "bg-white/[0.07]" : "active:bg-white/[0.04]")}
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.06]">
                      <Icon className="h-4 w-4 text-white/70" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] font-medium leading-tight">{title}</span>
                      <span className="mt-0.5 block text-[11.5px] leading-snug text-white/45">{note}</span>
                    </span>
                    <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-full border", on ? "border-white bg-white" : "border-white/25")}>
                      {on && <Check className="h-3 w-3 text-black" strokeWidth={3} />}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {error && <p className="px-1 text-[12.5px] text-rose-300">{error}</p>}

          <button
            type="button"
            onClick={send}
            disabled={sending}
            className={cn(
              "flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-[14.5px] font-semibold transition-transform active:scale-[0.99]",
              problem ? "bg-white/[0.08] text-white/45" : "bg-white text-black",
            )}
          >
            {sending && <Loader2 className="h-4 w-4 animate-spin" />}
            {sending ? "Sending…" : "Send for review"}
          </button>
        </>
      )}

      {mine.length > 0 && (
        <section className="space-y-2 pt-1">
          <p className={label}>Your submissions</p>
          <div className={cn(card, "divide-y divide-white/[0.06]")}>
            {mine.map((s) => {
              const st = STATUS[s.status] ?? STATUS.PENDING;
              return (
                <div key={s.id} className="flex items-center gap-3 px-3.5 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium">{s.company}</span>
                    <span className="block truncate text-[11.5px] text-white/45">
                      {[s.role, s.offerType, s.verdict, s.showName ? "Named" : "Anonymous"].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium", st.className)}>{st.text}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
