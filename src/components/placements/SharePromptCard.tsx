import { Check, ChevronRight, PenLine } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";
import { trackPlacements } from "@/lib/placementsTracking";
import { shareLink, type SharePromptCompany, type SharePrompts } from "@/lib/placements";
import { CompanyMark } from "@/components/placements/PlacementPieces";

const shell = "rounded-2xl border border-white/[0.08] bg-[hsl(0_0%_6.5%)]";

/** One company the student can still write about: logo, name, and why it's listed. */
function CompanyRow({ c, onTap }: { c: SharePromptCompany; onTap: () => void }) {
  return (
    <button
      type="button"
      onClick={onTap}
      disabled={c.shared}
      className={cn("flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left", c.shared ? "opacity-45" : "active:bg-white/[0.04]")}
    >
      <CompanyMark name={c.company} id={c.companyId} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-medium leading-tight">{c.company}</span>
        <span className={cn("mt-0.5 block text-[11px]", c.reason === "SELECTED" ? "text-emerald-300/80" : "text-white/40")}>
          {c.reason === "SELECTED" ? (c.kind === "PPO" ? "Your PPO" : "You got the offer") : "You interviewed"}
        </span>
      </span>
      {c.shared ? (
        <span className="flex items-center gap-1 text-[11px] font-medium text-white/60">
          <Check className="h-3.5 w-3.5" /> Shared
        </span>
      ) : (
        <span className="flex items-center gap-0.5 text-[12px] font-semibold text-white">
          Share <ChevronRight className="h-3.5 w-3.5 text-white/40" />
        </span>
      )}
    </button>
  );
}

/**
 * On the experiences page: the companies this student interviewed with that they haven't written up yet, each one
 * tap away from a filled-in share form. Falls back to the plain "share" entry when there are none.
 */
export function SharePromptCard({ prompts }: { prompts: SharePrompts | null }) {
  const navigate = useNavigate();
  const open = (c: SharePromptCompany) => {
    trackPlacements("experience_prompt_tap", { company: c.company, reason: c.reason });
    navigate(shareLink(c));
  };
  const companies = prompts?.companies ?? [];
  const left = companies.filter((c) => !c.shared);

  if (left.length === 0) {
    return (
      <button type="button" onClick={() => navigate("/placements/experiences/share")} className={cn(shell, "flex items-center gap-3 px-3.5 py-3 text-left active:bg-white/[0.05]")}>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.07]">
          <PenLine className="h-4 w-4 text-white/80" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-semibold leading-tight">{companies.length > 0 ? "Thanks for sharing! Add another" : "Share your interview experience"}</span>
          <span className="mt-0.5 block truncate text-[11.5px] text-white/45">Docs link, text or .md file · named or anonymous, your choice</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-white/30" />
      </button>
    );
  }

  const shown = [...left.slice(0, 4), ...companies.filter((c) => c.shared)].slice(0, 5);
  const more = left.length - Math.min(4, left.length);
  const done = companies.length - left.length;
  return (
    <section className={cn(shell, "overflow-hidden")}>
      <div className="flex items-start gap-3 px-3.5 pb-2 pt-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.07]">
          <PenLine className="h-4 w-4 text-white/80" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-semibold leading-tight">
            {left.length === 1 ? `Share your ${left[0].company} interview` : `You can share ${left.length} interviews`}
          </p>
          <p className="mt-0.5 text-[11.5px] leading-snug text-white/45">
            {done > 0 ? `${done} shared · ` : ""}Juniors read these before the same rounds. Named or anonymous, your choice.
          </p>
        </div>
      </div>
      <div className="divide-y divide-white/[0.05] border-t border-white/[0.05]">
        {shown.map((c) => (
          <CompanyRow key={c.companyId} c={c} onTap={() => open(c)} />
        ))}
      </div>
      {more > 0 && (
        <button type="button" onClick={() => open(left[4])} className="w-full border-t border-white/[0.05] py-2 text-[11.5px] font-medium text-white/45 active:bg-white/[0.04]">
          +{more} more
        </button>
      )}
    </section>
  );
}
