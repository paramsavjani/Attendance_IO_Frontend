import { useEffect, useRef, useState, type ReactElement } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PlacementInsights as Insights } from "@/lib/placements";
import { trackPlacements } from "@/lib/placementsTracking";

/**
 * Logs `insights_chart_view {chart, position, of}` once, the first time at least half of the chart is on screen.
 * Mounted only while the insights are open, so each expand counts each chart at most once.
 */
function SeenOnce({ chart, position, of, children }: { chart: string; position: number; of: number; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          trackPlacements("insights_chart_view", { chart, position, of });
          io.disconnect();
        }
      },
      { threshold: 0.5 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [chart, position, of]);
  return <div ref={ref}>{children}</div>;
}

/** "2026-07" → "Jul" */
const monthName = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short" }).slice(0, 3);
const lpa = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

const C = {
  violet: "#A78BFA",
  rose: "#FB7185",
  blue: "#60A5FA",
  amber: "#FBBF24",
  teal: "#2DD4BF",
  green: "#34D399",
  gray: "#52525B",
  tiers: ["#1E3A8A", "#2563EB", "#60A5FA", "#BFDBFE"],
};

interface Series {
  label: string;
  color: string;
  values: number[];
}

const H = 150;
const TOP = 18;
const BASE = 124;

/** Month columns of stacked bars with a total on top; scrolls sideways past seven months. */
function MonthBars({ months, series, format = String }: { months: string[]; series: Series[]; format?: (v: number) => string }) {
  const col = 50;
  const width = Math.max(320, months.length * col);
  const step = width / months.length;
  const totals = months.map((_, i) => series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0));
  const max = Math.max(1, ...totals);
  const y = (v: number) => BASE - ((BASE - TOP) * v) / max;
  const bw = Math.min(26, step * 0.55);
  return (
    <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none]">
      <svg viewBox={`0 0 ${width} ${H}`} className="block w-full" style={months.length > 7 ? { minWidth: width } : undefined} role="img"
        aria-label={months.map((m, i) => `${monthName(m)} ${format(totals[i])}`).join(", ")}>
        <line x1="0" x2={width} y1={BASE} y2={BASE} stroke="white" strokeOpacity="0.08" />
        {months.map((m, i) => {
          const cx = step * i + step / 2;
          let base = 0;
          const segs = series.map((s) => ({ v: s.values[i] ?? 0, color: s.color })).filter((s) => s.v > 0);
          return (
            <g key={m}>
              {segs.map((seg, j) => {
                const y0 = y(base);
                base += seg.v;
                const y1 = y(base);
                const top = j === segs.length - 1;
                const gap = j > 0 ? 1.5 : 0;
                const h = Math.max(0, y0 - y1 - gap);
                const r = top ? Math.min(4, h) : 0;
                const x = cx - bw / 2;
                return (
                  <path
                    key={j}
                    d={`M${x} ${y0 - gap}V${y1 + r}q0 -${r} ${r} -${r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${y0 - gap}z`}
                    fill={seg.color}
                  />
                );
              })}
              {totals[i] > 0 && (
                <text x={cx} y={y(totals[i]) - 5} textAnchor="middle" fontSize="11" fontWeight="700" fill="white">
                  {format(totals[i])}
                </text>
              )}
              <text x={cx} y={BASE + 16} textAnchor="middle" fontSize="11" fill="white" fillOpacity="0.55">
                {monthName(m)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Labelled horizontal bars, largest value full width. */
function RowBars({ rows, color }: { rows: { label: string; value: number }[]; color: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="space-y-1.5 py-1">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-2.5">
          <span className="w-[86px] shrink-0 truncate text-[11.5px] text-white/55">{r.label}</span>
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <div className="h-3.5 rounded-r-[4px]" style={{ width: `${(r.value / max) * 82}%`, minWidth: r.value > 0 ? 3 : 0, background: color }} />
            <span className="text-[11.5px] font-semibold tabular-nums text-white">{r.value}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5 text-[10.5px] text-white/65">
          <i className="h-2 w-2 rounded-[2px]" style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

function Chart({ title, subtitle, legend, takeaway, children, className }: {
  title: string;
  subtitle: string;
  legend?: { label: string; color: string }[];
  takeaway?: string | null;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("px-4 pb-3 pt-3", className)}>
      <h3 className="text-[14px] font-semibold leading-snug">{title}</h3>
      <p className="mt-0.5 text-[11.5px] leading-snug text-white/50">{subtitle}</p>
      {legend && <Legend items={legend} />}
      <div className="mt-2">{children}</div>
      {takeaway && <p className="mt-2 border-t border-white/[0.06] pt-2 text-[11.5px] leading-snug text-white/80">{takeaway}</p>}
    </section>
  );
}

const maxBy = <T,>(rows: T[], value: (r: T) => number) => rows.reduce<T | null>((best, r) => (best == null || value(r) > value(best) ? r : best), null);

/**
 * Month-by-month charts for the season: all behind one button under the placed-by-month card. Built from the summary's insights, so
 * they follow every placement data update.
 */
export function PlacementInsights({ insights, cardClassName }: { insights: Insights; cardClassName: string }) {
  const [open, setOpen] = useState(false);
  const cm = insights.companiesByMonth;
  const months = cm.map((m) => m.month);
  const om = insights.offersByMonth;
  const charts: ReactElement[] = [];

  if (om.length >= 2) {
    const peak = maxBy(om, (m) => m.campus + m.ppo);
    charts.push(
      <Chart key="offers" className={cardClassName} title="Offers each month" subtitle="Every offer by the month it was announced"
        legend={[{ label: "Campus", color: C.blue }, { label: "PPO", color: C.amber }]}
        takeaway={peak && `Most offers in ${monthName(peak.month)}: ${peak.campus + peak.ppo}${peak.ppo ? `, ${peak.ppo} of them PPOs` : ""}`}>
        <MonthBars months={om.map((m) => m.month)} series={[
          { label: "Campus", color: C.blue, values: om.map((m) => m.campus) },
          { label: "PPO", color: C.amber, values: om.map((m) => m.ppo) },
        ]} />
      </Chart>
    );
  }

  if (cm.length >= 2) {
    const busiest = maxBy(cm, (m) => m.companies);
    charts.push(
      <Chart key="companies" className={cardClassName} title="Companies visiting" subtitle="Companies by the month their B.Tech drive opened"
        takeaway={busiest && `Busiest month: ${monthName(busiest.month)}, with ${busiest.companies} companies`}>
        <MonthBars months={months} series={[{ label: "Companies", color: C.violet, values: cm.map((m) => m.companies) }]} />
      </Chart>
    );
    const priced = cm.filter((m) => m.averageCtcLpa != null);
    const first = priced[0];
    const last = priced[priced.length - 1];
    charts.push(
      <Chart key="avg" className={cardClassName} title="Average package of companies coming" subtitle="Mean package in each month's JDs, in LPA (a range counts at its minimum)"
        takeaway={first && last && first !== last ? `₹${lpa(first.averageCtcLpa!)} LPA in ${monthName(first.month)}, ₹${lpa(last.averageCtcLpa!)} LPA in ${monthName(last.month)}` : null}>
        <MonthBars months={months} series={[{ label: "Average", color: C.rose, values: cm.map((m) => m.averageCtcLpa ?? 0) }]} format={lpa} />
      </Chart>
    );
  }

  if (cm.length >= 2) {
    const big = maxBy(cm, (m) => m.companies);
    const known = big ? big.under6 + big.from6To10 + big.from10To20 + big.from20 : 0;
    charts.push(
      <Chart key="tiers" className={cardClassName} title="Package tiers of companies" subtitle="Companies each month by their JD package"
        legend={[{ label: "Under 6", color: C.tiers[0] }, { label: "6–10", color: C.tiers[1] }, { label: "10–20", color: C.tiers[2] }, { label: "20+ LPA", color: C.tiers[3] }]}
        takeaway={big && known ? `${monthName(big.month)}: ${big.under6 + big.from6To10} of ${known} companies offered under 10 LPA` : null}>
        <MonthBars months={months} series={[
          { label: "Under 6", color: C.tiers[0], values: cm.map((m) => m.under6) },
          { label: "6–10", color: C.tiers[1], values: cm.map((m) => m.from6To10) },
          { label: "10–20", color: C.tiers[2], values: cm.map((m) => m.from10To20) },
          { label: "20+", color: C.tiers[3], values: cm.map((m) => m.from20) },
        ]} />
      </Chart>
    );
    const total = cm.reduce((n, m) => n + m.companies, 0);
    const internOnly = cm.reduce((n, m) => n + m.internship, 0);
    charts.push(
      <Chart key="types" className={cardClassName} title="What companies are offering" subtitle="Companies each month by offer type"
        legend={[{ label: "Internship", color: C.teal }, { label: "Internship + job", color: C.violet }, { label: "Job", color: C.amber }]}
        takeaway={total ? `Internship only: ${internOnly} of ${total} companies this season` : null}>
        <MonthBars months={months} series={[
          { label: "Internship", color: C.teal, values: cm.map((m) => m.internship) },
          { label: "Internship + job", color: C.violet, values: cm.map((m) => m.internshipAndJob) },
          { label: "Job", color: C.amber, values: cm.map((m) => m.job) },
        ]} />
      </Chart>
    );
    const awaiting = cm.reduce((n, m) => n + m.awaiting, 0);
    charts.push(
      <Chart key="outcomes" className={cardClassName} title="Drive outcomes by month" subtitle="Companies by the month their drive opened, and how their result went"
        legend={[{ label: "Selected someone", color: C.green }, { label: "No one selected", color: C.rose }, { label: "Awaiting result", color: C.gray }]}
        takeaway={awaiting ? `${awaiting} ${awaiting === 1 ? "company is" : "companies are"} still awaiting results` : "Every company has announced its result"}>
        <MonthBars months={months} series={[
          { label: "Selected someone", color: C.green, values: cm.map((m) => m.selected) },
          { label: "No one selected", color: C.rose, values: cm.map((m) => m.noneSelected) },
          { label: "Awaiting result", color: C.gray, values: cm.map((m) => m.awaiting) },
        ]} />
      </Chart>
    );
  }

  const bands = insights.packageBands.filter((b, i) => b.students > 0 || i > 0);
  const placed = bands.reduce((n, b) => n + b.students, 0);
  if (placed > 0) {
    const top = maxBy(bands, (b) => b.students);
    charts.push(
      <Chart key="bands" className={cardClassName} title="Where packages land" subtitle={`Placed students by their best offer (${placed} with a known package)`}
        takeaway={top && `Most students are in the ${top.label} LPA range (${top.students})`}>
        <RowBars rows={bands.map((b) => ({ label: `${b.label} LPA`, value: b.students }))} color={C.blue} />
      </Chart>
    );
  }

  if (insights.locations.length > 0) {
    const [first, second] = insights.locations;
    charts.push(
      <Chart key="locations" className={cardClassName} title="Where the jobs are" subtitle="Companies by job location"
        takeaway={`${first.city} leads with ${first.companies} companies${second ? `; ${second.city} is next with ${second.companies}` : ""}`}>
        <RowBars rows={insights.locations.map((l) => ({ label: l.city, value: l.companies }))} color={C.teal} />
      </Chart>
    );
  }

  if (charts.length === 0) return null;

  return (
    <div className="space-y-3">
      {open &&
        charts.map((c, i) => (
          <SeenOnce key={String(c.key)} chart={String(c.key)} position={i + 1} of={charts.length}>
            {c}
          </SeenOnce>
        ))}
      <button
        type="button"
        onClick={() => {
          if (!open) trackPlacements("insights_expand", { charts: charts.length });
            else trackPlacements("insights_collapse", {});
          setOpen(!open);
        }}
        className="flex h-10 w-full items-center justify-center gap-1.5 rounded-2xl border border-white/[0.08] bg-white/[0.035] text-[12.5px] font-medium text-white/75 active:scale-[0.99]"
      >
        {open ? "Show fewer insights" : "Show more insights"}
        <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
      </button>
    </div>
  );
}
