// src/modules/finance/components/AnalyticsDashboard.jsx
"use client";

import { useMemo, useState } from "react";
import {
  PieChart, Pie, Cell, Tooltip, ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  AreaChart, Area, LineChart, Line, ComposedChart, Legend,
  ReferenceLine,
} from "recharts";
import CategoryIcon from "./CategoryIcon";
import { formatCurrency, tone } from "../lib/format";
import { monthLabel } from "../lib/dates";
import {
  TOOLTIP_STYLE,
  AXIS_STYLE,
  colorFor,
  colorForName,
} from "../lib/chart-config";
import { SkeletonStatGrid, SkeletonChart } from "@/components/ui/skeleton";
import { cn } from "@/core/utils/cn";

/* ════════════════════════════════════════════════════════════
   Expected `data` shape
   ────────────────────────────────────────────────────────────
   EXISTING (unchanged):
     summary, byCategory, byDomain, trend, topCategories, weekday

   NEW (all optional — a card simply hides if its data is missing):
     daily:  [{ date: "2026-11-05", expense: 1200, income?: 0 }]
             → powers "Day-wise expenses" AND "Week-wise expenses"
     domainBreakdown: [{
               id, name, color?, total,
               children: [{ name, total }]      // sub categories
             }]
             → powers "Main vs sub categories" stacked bar
             (fallback: if byCategory rows carry `domainName`, they are grouped)
     weekly: [{ week: 1, expense: 4300 }]       // optional, only used if `daily` absent
   ════════════════════════════════════════════════════════════ */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const EXPENSE_RED = "#e11d48";
const INCOME_GREEN = "#10b981";
const SAVINGS_VIOLET = "#8b5cf6";
const AMBER = "#f59e0b";

const parseYMD = (s) => {
  const [y, m, d] = String(s).slice(0, 10).split("-").map(Number);
  return { y, m, d };
};
const daysInMonth = (y, m) => new Date(y, m, 0).getDate();
const weekOfMonth = (d) => (d <= 7 ? 1 : d <= 14 ? 2 : d <= 21 ? 3 : 4); // 22–end → week 4
const axisProps = {
  ...AXIS_STYLE,
  tick: { ...(AXIS_STYLE?.tick ?? {}), fill: "currentColor", fontSize: 11 },
  tickLine: false,
  axisLine: false,
};

export default function AnalyticsDashboard({ data, loading }) {
  if (loading || !data) return <AnalyticsSkeleton />;

  const {
    summary,
    byCategory = [],
    byDomain = [],
    trend = [],
    topCategories = [],
    daily = [],
    weekly,
    domainBreakdown,
    weekday,
  } = data;

  const hasData = summary.totalIncome > 0 || summary.totalExpense > 0;

  if (!hasData) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed px-4 py-16 text-center sm:py-20">
        <p className="text-sm font-medium">No data in this range</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Adjust filters or add transactions to see analytics.
        </p>
      </div>
    );
  }

  // Stable colors by name so a category looks the same in every chart.
  const colorByName = {};
  [...byCategory, ...byDomain, ...topCategories].forEach((c) => {
    const key = c.name ?? c.categoryId ?? c.id;
    if (key && !colorByName[key]) colorByName[key] = c.color ?? colorForName(key);
  });

  const hasDaily = daily.length > 0;
  const hasWeekly = hasDaily || (weekly && weekly.length > 0);

  return (
    <div className="space-y-3 sm:space-y-4">
      <SummaryGrid summary={summary} />

      <Card title="Budget overview" subtitle="How much of your income was spent">
        <BudgetStackedBar summary={summary} />
      </Card>

      <StorageBar
      summary={summary}
      byCategory={byCategory}
      domainBreakdown={domainBreakdown}
      colorByName={colorByName}
    />

      {trend.length > 0 && (
        <Card
          title="Income vs expense"
          subtitle="Period comparison with savings, expense trend and savings rate"
        >
          <IncomeExpenseTrend data={trend} />
        </Card>
      )}

     

      <div className="grid gap-3 sm:gap-4 lg:grid-cols-5">
        <Card title="Top categories" subtitle="Where most of your money went" className="lg:col-span-2">
          <TopCategoriesList items={topCategories} colorByName={colorByName} />
        </Card>
        <Card title="Spending by category" subtitle="Share of total expense" className="lg:col-span-3">
          <CategoryDonut data={byCategory} colorByName={colorByName} />
        </Card>
      </div>

      <MainSubStack domainBreakdown={domainBreakdown} byCategory={byCategory} />

      {byCategory.length > 0 && (
        <Card title="Category breakdown" subtitle="Ranked by total spend">
          <CategoryBreakdown data={byCategory} colorByName={colorByName} />
        </Card>
      )}

      {hasWeekly && (
        <Card
          title="Week-wise expenses"
          subtitle="Week 1 (1–7) · Week 2 (8–14) · Week 3 (15–21) · Week 4 (22–end)"
        >
          <WeeklyBars daily={daily} weeklyProp={weekly} />
        </Card>
      )}

      {hasDaily && (
        <Card title="Day-wise expenses" subtitle="Spending on each day">
          <DailyBars daily={daily} />
        </Card>
      )}

     

      {byDomain.length > 0 && (
        <Card title="Domains" subtitle="Income and expenses grouped by top-level category">
          <DomainSplit data={byDomain} colorByName={colorByName} />
        </Card>
      )}
    </div>
  );
}

/* ═════════════════ Storage-style income bar ═════════════════ */

function StorageBar({ summary, byCategory, domainBreakdown, colorByName }) {
  const [mode, setMode] = useState("category"); // "category" | "main"
  const [active, setActive] = useState(null);
  const { totalIncome, totalExpense } = summary;

  const segments = useMemo(() => {
    const src =
      mode === "main" && domainBreakdown?.length
        ? domainBreakdown.map((d) => ({
            key: `d-${d.id}`,
            name: d.name,
            total: d.total,
            color: d.color ?? colorByName[d.name] ?? colorForName(d.name),
          }))
        : byCategory.map((c, i) => ({
            key: `c-${c.categoryId ?? c.name}`,
            name: c.name,
            total: c.total,
            color: c.color ?? colorByName[c.name] ?? colorFor(i),
          }));

    const sorted = src.filter((s) => s.total > 0).sort((a, b) => b.total - a.total);
    const MAX = 8;
    if (sorted.length <= MAX) return sorted;

    const head = sorted.slice(0, MAX - 1);
    const rest = sorted.slice(MAX - 1);
    return [
      ...head,
      {
        key: "__other",
        name: `Other (${rest.length})`,
        total: rest.reduce((s, r) => s + r.total, 0),
        color: "#94a3b8",
      },
    ];
  }, [mode, byCategory, domainBreakdown, colorByName]);

  const free = Math.max(0, totalIncome - totalExpense);
  const overspent = totalExpense > totalIncome && totalIncome > 0;
  const scale = Math.max(totalIncome, totalExpense);

  const items = useMemo(() => {
    const all = [...segments];
    if (free > 0) {
      all.push({ key: "__free", name: "Available (savings)", total: free, color: "#10b981", isFree: true });
    }
    let acc = 0;
    return all.map((it) => {
      const pct = scale > 0 ? (it.total / scale) * 100 : 0;
      const center = acc + pct / 2;
      acc += pct;
      return { ...it, pct, center };
    });
  }, [segments, free, scale]);

  // Hide if the category data doesn't add up to total expense (e.g. a type filter is applied)
  const catSum = byCategory.reduce((s, c) => s + c.total, 0);
  const mismatch = Math.abs(catSum - totalExpense) > Math.max(1, totalExpense * 0.01);
  if (!(totalExpense > 0) || scale <= 0 || mismatch) return null;

  const activeItem = items.find((i) => i.key === active) ?? null;
  const incomeMarkerPct = overspent ? (totalIncome / scale) * 100 : null;
  const usedPct = totalIncome > 0 ? (totalExpense / totalIncome) * 100 : 0;

  const bind = (key) => ({
    onMouseEnter: () => setActive(key),
    onFocus: () => setActive(key),
    onBlur: () => setActive(null),
    onClick: () => setActive((a) => (a === key ? null : key)), // tap to toggle on touch
  });

  return (
    <Card
      title="Income storage"
      subtitle="Your income is the disk — expenses fill it, free space is your savings"
      action={
        domainBreakdown?.length ? (
          <div className="flex rounded-full border border-border/60 p-0.5 text-[11px] font-medium">
            {[
              ["category", "Categories"],
              ["main", "Main"],
            ].map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setMode(k);
                  setActive(null);
                }}
                className={cn(
                  "rounded-full px-2.5 py-1 transition-colors",
                  mode === k ? "bg-muted text-foreground" : "text-muted-foreground"
                )}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null
      }
    >
      {/* Headline numbers, like "128 GB used of 256 GB" */}
      <div className="mb-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="text-lg font-semibold tabular-nums sm:text-xl">
          {formatCurrency(totalExpense)}
        </span>
        <span className="text-xs text-muted-foreground">
          spent of {formatCurrency(totalIncome)} income
          {totalIncome > 0 && ` · ${usedPct.toFixed(0)}% used`}
        </span>
      </div>

      {/* Bar + floating tooltip (room above is reserved so nothing jumps) */}
      <div className="relative mt-12" onMouseLeave={() => setActive(null)}>
        {activeItem && (
          <div
            className="pointer-events-none absolute bottom-full z-10 mb-2 max-w-[220px] rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs shadow-lg"
            style={{
              left: `${Math.min(80, Math.max(20, activeItem.center))}%`,
              transform: "translateX(-50%)",
            }}
          >
            <div className="flex items-center gap-1.5 font-semibold">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: activeItem.color }} />
              <span className="truncate">{activeItem.name}</span>
            </div>
            <div className="mt-0.5 tabular-nums text-muted-foreground">
              {formatCurrency(activeItem.total)} ·{" "}
              {totalIncome > 0
                ? `${((activeItem.total / totalIncome) * 100).toFixed(1)}% of income`
                : `${activeItem.pct.toFixed(1)}%`}
            </div>
          </div>
        )}

        <div className="relative">
          <div className="flex h-14 w-full gap-[2px] overflow-hidden rounded-2xl border border-border/60 bg-muted/30 p-[3px] sm:h-16">
            {items.map((it) => {
              const dimmed = active && active !== it.key;
              return (
                <button
                  key={it.key}
                  type="button"
                  aria-label={`${it.name}: ${formatCurrency(it.total)}`}
                  {...bind(it.key)}
                  className={cn(
                    "h-full rounded-lg outline-none transition-all duration-200 focus-visible:ring-2 focus-visible:ring-primary",
                    dimmed ? "opacity-40" : "opacity-100",
                    active === it.key && "brightness-110"
                  )}
                  style={{
                    flexGrow: it.total,
                    flexBasis: 0,
                    minWidth: 4,
                    ...(it.isFree
                      ? {
                          backgroundColor: "transparent",
                          border: "1.5px dashed rgb(16 185 129 / 0.6)",
                          backgroundImage:
                            "repeating-linear-gradient(45deg, transparent 0 6px, rgb(16 185 129 / 0.12) 6px 12px)",
                        }
                      : { backgroundColor: it.color }),
                  }}
                />
              );
            })}
          </div>

          {overspent && (
            <div
              className="pointer-events-none absolute -bottom-1 -top-1 w-0.5 bg-foreground/80"
              style={{ left: `${incomeMarkerPct}%` }}
              title="Income limit"
            />
          )}
        </div>
      </div>

      {overspent && (
        <p className="mt-2 text-xs text-red-500">
          Spending is {formatCurrency(totalExpense - totalIncome)} over income — the line marks where your income ends.
        </p>
      )}

      {/* Legend (also hover/tap-able) */}
      <div className="mt-4 grid grid-cols-1 gap-x-4 gap-y-1 min-[420px]:grid-cols-2 lg:grid-cols-3">
        {items.map((it) => (
          <button
            key={it.key}
            type="button"
            {...bind(it.key)}
            className={cn(
              "flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors",
              active === it.key ? "bg-muted" : "hover:bg-muted/50"
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-sm"
                style={{
                  backgroundColor: it.isFree ? "transparent" : it.color,
                  border: it.isFree ? "1.5px dashed #10b981" : "none",
                }}
              />
              <span className="truncate">{it.name}</span>
            </span>
            <span className="shrink-0 tabular-nums text-muted-foreground">
              {formatCurrency(it.total, { compact: true })}
              <span className="ml-1.5 text-[10px]">
                {totalIncome > 0 ? ((it.total / totalIncome) * 100).toFixed(0) : it.pct.toFixed(0)}%
              </span>
            </span>
          </button>
        ))}
      </div>
    </Card>
  );
}

/* ═════════════════ Layout primitives ═════════════════ */

function AnalyticsSkeleton() {
  return (
    <div className="space-y-3 sm:space-y-4">
      <SkeletonStatGrid />
      <SkeletonChart height={120} />
      <SkeletonChart height={320} />
      <div className="grid gap-3 sm:gap-4 lg:grid-cols-2">
        <SkeletonChart height={260} />
        <SkeletonChart height={260} />
      </div>
      <SkeletonChart height={360} />
      <SkeletonChart height={320} />
    </div>
  );
}

function Card({ title, subtitle, children, className, action }) {
  return (
    <section
      className={cn(
        "min-w-0 rounded-2xl border border-border/70 bg-card p-3 sm:p-4 md:p-5",
        className
      )}
    >
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2 sm:mb-4">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">{title}</h3>
          {subtitle && (
            <p className="text-[11px] text-muted-foreground sm:text-xs">{subtitle}</p>
          )}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function ChartBox({ children, className }) {
  return (
    <div className={cn("h-[240px] w-full text-muted-foreground sm:h-[290px]", className)}>
      <ResponsiveContainer width="100%" height="100%">
        {children}
      </ResponsiveContainer>
    </div>
  );
}

function MiniStat({ label, value, sub, valueClass }) {
  return (
    <div className="min-w-0 rounded-xl border border-border/60 bg-muted/20 px-3 py-2">
      <div className="truncate text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      <div className={cn("truncate text-sm font-semibold tabular-nums", valueClass)}>
        {value}
      </div>
      {sub && <div className="truncate text-[11px] text-muted-foreground">{sub}</div>}
    </div>
  );
}

function ToggleChip({ active, onClick, color, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
        active
          ? "border-border bg-muted text-foreground"
          : "border-border/60 text-muted-foreground hover:bg-muted/50"
      )}
    >
      <span
        className="h-2 w-2 rounded-full"
        style={{ backgroundColor: active ? color : "transparent", border: `1.5px solid ${color}` }}
      />
      {children}
    </button>
  );
}

function Empty({ text }) {
  return (
    <div className="grid h-[160px] place-items-center text-sm text-muted-foreground">
      {text}
    </div>
  );
}

/* ═════════════════ Summary ═════════════════ */

function SummaryGrid({ summary }) {
  const { totalIncome, totalExpense, netSavings, savingsRate } = summary;
  const rateTone =
    savingsRate >= 20 ? tone.income : savingsRate >= 0 ? tone.warn : tone.expense;

  return (
    <div className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-4">
      <SummaryCard
        label="Total income"
        value={formatCurrency(totalIncome)}
        tone={tone.income}
        accent="from-green-500 to-emerald-500"
      />
      <SummaryCard
        label="Total expense"
        value={formatCurrency(totalExpense)}
        tone={tone.expense}
        accent="from-red-500 to-rose-500"
      />
      <SummaryCard
        label="Net savings"
        value={formatCurrency(netSavings)}
        tone={netSavings >= 0 ? tone.income : tone.expense}
        accent={netSavings >= 0 ? "from-primary to-magenta-500" : "from-red-500 to-rose-500"}
      />
      <SummaryCard
        label="Savings rate"
        value={`${Number(savingsRate ?? 0).toFixed(1)}%`}
        tone={rateTone}
        accent="from-amber-500 to-orange-500"
      />
    </div>
  );
}

function SummaryCard({ label, value, tone: t, accent }) {
  return (
    <div className="group relative min-w-0 overflow-hidden rounded-2xl border border-border/70 bg-card p-3 transition-all hover:-translate-y-0.5 hover:shadow-[var(--shadow-glow)] sm:p-4">
      <div
        className={cn(
          "absolute right-0 top-0 h-16 w-16 translate-x-6 -translate-y-6 rounded-full bg-gradient-to-br opacity-20 blur-2xl transition-opacity group-hover:opacity-40",
          accent
        )}
      />
      <div className="relative">
        <div className="truncate text-[10px] font-medium uppercase tracking-wider text-muted-foreground sm:text-[11px]">
          {label}
        </div>
        <div className={cn("mt-1 truncate text-lg font-semibold tabular-nums sm:mt-1.5 sm:text-2xl", t.text)}>
          {value}
        </div>
      </div>
    </div>
  );
}

/* ═════════════════ Budget stacked bar ═════════════════ */

function BudgetStackedBar({ summary }) {
  const { totalIncome, totalExpense } = summary;
  const remaining = Math.max(0, totalIncome - totalExpense);
  const spentPct = totalIncome > 0 ? Math.min(100, (totalExpense / totalIncome) * 100) : 0;
  const savedPct = totalIncome > 0 ? (remaining / totalIncome) * 100 : 0;
  const overspent = totalExpense > totalIncome && totalIncome > 0;

  return (
    <div className="space-y-4">
      <div className="flex h-11 w-full overflow-hidden rounded-2xl border border-border/60 bg-muted/40 sm:h-12">
        {totalIncome > 0 ? (
          <>
            <div
              className="flex h-full items-center justify-center bg-gradient-to-r from-red-500 to-rose-500 text-[11px] font-semibold text-white transition-all duration-500 sm:text-xs"
              style={{ width: `${spentPct}%` }}
            >
              {spentPct > 14 && `Spent ${spentPct.toFixed(0)}%`}
            </div>
            <div
              className="flex h-full items-center justify-center bg-gradient-to-r from-primary to-magenta-500 text-[11px] font-semibold text-white transition-all duration-500 sm:text-xs"
              style={{ width: `${savedPct}%` }}
            >
              {savedPct > 14 && `Saved ${savedPct.toFixed(0)}%`}
            </div>
          </>
        ) : (
          <div className="flex h-full w-full items-center justify-center text-xs text-muted-foreground">
            No income recorded
          </div>
        )}
      </div>

      {overspent && (
        <p className="text-xs text-red-500">
          You spent {formatCurrency(totalExpense - totalIncome)} more than you earned in this range.
        </p>
      )}

      <div className="grid grid-cols-3 gap-2 text-xs sm:flex sm:flex-wrap sm:gap-x-5">
        <LegendChip color={INCOME_GREEN} label="Income" value={formatCurrency(totalIncome)} />
        <LegendChip color={EXPENSE_RED} label="Spent" value={formatCurrency(totalExpense)} />
        <LegendChip color="#a855f7" label="Saved" value={formatCurrency(remaining)} />
      </div>
    </div>
  );
}

function LegendChip({ color, label, value }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-2">
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
        <span className="text-muted-foreground">{label}</span>
      </span>
      <span className="truncate font-semibold tabular-nums">{value}</span>
    </div>
  );
}

/* ═════════════════ Income vs expense (rich trend) ═════════════════ */

function IncomeExpenseTrend({ data }) {
  const [show, setShow] = useState({ savings: true, trend: true, rate: false });
  const toggle = (k) => setShow((s) => ({ ...s, [k]: !s[k] }));

  const { shaped, stats } = useMemo(() => {
    const rows = data.map((t, i) => {
      const window = data.slice(Math.max(0, i - 2), i + 1); // 3-period moving average
      const ma = window.reduce((s, x) => s + x.expense, 0) / window.length;
      return {
        ...t,
        label: monthLabel(t.period),
        expenseTrend: Math.round(ma),
        savingsRate: t.income > 0 ? (t.savings / t.income) * 100 : 0,
      };
    });
    const n = rows.length || 1;
    const best = rows.reduce((a, b) => (b.savings > a.savings ? b : a), rows[0]);
    const peak = rows.reduce((a, b) => (b.expense > a.expense ? b : a), rows[0]);
    return {
      shaped: rows,
      stats: {
        avgIncome: rows.reduce((s, r) => s + r.income, 0) / n,
        avgExpense: rows.reduce((s, r) => s + r.expense, 0) / n,
        best,
        peak,
      },
    };
  }, [data]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        <ToggleChip active={show.savings} onClick={() => toggle("savings")} color={SAVINGS_VIOLET}>
          Net savings
        </ToggleChip>
        <ToggleChip active={show.trend} onClick={() => toggle("trend")} color={AMBER}>
          Expense trend
        </ToggleChip>
        <ToggleChip active={show.rate} onClick={() => toggle("rate")} color="#0ea5e9">
          Savings rate
        </ToggleChip>
      </div>

      <ChartBox className="sm:h-[320px]">
        <ComposedChart data={shaped} margin={{ top: 8, right: show.rate ? 0 : 4, left: -8, bottom: 0 }} barCategoryGap="22%">
          <CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.25} />
          <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" minTickGap={12} />
          <YAxis
            yAxisId="left"
            width={48}
            {...axisProps}
            tickFormatter={(v) => formatCurrency(v, { compact: true })}
          />
          {show.rate && (
            <YAxis
              yAxisId="right"
              orientation="right"
              width={40}
              {...axisProps}
              tickFormatter={(v) => `${Math.round(v)}%`}
            />
          )}
          <Tooltip
            formatter={(v, name) =>
              name === "Savings rate" ? `${Number(v).toFixed(1)}%` : formatCurrency(v)
            }
            contentStyle={TOOLTIP_STYLE}
            labelStyle={{ color: "hsl(var(--foreground))", fontWeight: 600 }}
          />
          <Legend wrapperStyle={{ fontSize: 11 }} iconType="circle" />
          <Bar yAxisId="left" dataKey="income" name="Income" fill={INCOME_GREEN} radius={[6, 6, 0, 0]} maxBarSize={32} />
          <Bar yAxisId="left" dataKey="expense" name="Expense" fill={EXPENSE_RED} radius={[6, 6, 0, 0]} maxBarSize={32} />
          {show.savings && (
            <Line
              yAxisId="left"
              type="monotone"
              dataKey="savings"
              name="Net savings"
              stroke={SAVINGS_VIOLET}
              strokeWidth={2.5}
              dot={{ r: 3, strokeWidth: 2, stroke: "white", fill: SAVINGS_VIOLET }}
            />
          )}
          {show.trend && (
            <Line
              yAxisId="left"
              type="monotone"
              dataKey="expenseTrend"
              name="Expense trend (3-period avg)"
              stroke={AMBER}
              strokeWidth={2}
              strokeDasharray="5 4"
              dot={false}
            />
          )}
          {show.rate && (
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="savingsRate"
              name="Savings rate"
              stroke="#0ea5e9"
              strokeWidth={2}
              dot={{ r: 2.5 }}
            />
          )}
        </ComposedChart>
      </ChartBox>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <MiniStat label="Avg income" value={formatCurrency(stats.avgIncome)} valueClass="text-emerald-500" />
        <MiniStat label="Avg expense" value={formatCurrency(stats.avgExpense)} valueClass="text-rose-500" />
        <MiniStat
          label="Best savings"
          value={formatCurrency(stats.best?.savings ?? 0)}
          sub={stats.best?.label}
        />
        <MiniStat
          label="Highest expense"
          value={formatCurrency(stats.peak?.expense ?? 0)}
          sub={stats.peak?.label}
        />
      </div>
    </div>
  );
}

/* ═════════════════ Savings + cumulative ═════════════════ */

function SavingsLine({ data }) {
  const shaped = data.map((t) => ({ ...t, label: monthLabel(t.period) }));
  return (
    <ChartBox>
      <AreaChart data={shaped} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
        <defs>
          <linearGradient id="savingsArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-primary)" stopOpacity={0.35} />
            <stop offset="100%" stopColor="var(--color-primary)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.25} />
        <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" minTickGap={12} />
        <YAxis width={48} {...axisProps} tickFormatter={(v) => formatCurrency(v, { compact: true })} />
        <ReferenceLine y={0} stroke="hsl(var(--border))" />
        <Tooltip
          formatter={(v) => formatCurrency(v)}
          contentStyle={TOOLTIP_STYLE}
          labelStyle={{ color: "hsl(var(--foreground))", fontWeight: 600 }}
        />
        <Area
          type="monotone"
          dataKey="savings"
          name="Savings"
          stroke="var(--color-primary)"
          strokeWidth={2.5}
          fill="url(#savingsArea)"
          dot={{ r: 3, fill: "var(--color-primary)", strokeWidth: 2, stroke: "white" }}
          activeDot={{ r: 5 }}
        />
      </AreaChart>
    </ChartBox>
  );
}

function CumulativeSavings({ data }) {
  const shaped = useMemo(() => {
    let running = 0;
    return data.map((t) => {
      running += t.savings;
      return { label: monthLabel(t.period), cumulative: running };
    });
  }, [data]);

  return (
    <ChartBox>
      <LineChart data={shaped} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.25} />
        <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" minTickGap={12} />
        <YAxis width={48} {...axisProps} tickFormatter={(v) => formatCurrency(v, { compact: true })} />
        <ReferenceLine y={0} stroke="hsl(var(--border))" />
        <Tooltip
          formatter={(v) => formatCurrency(v)}
          contentStyle={TOOLTIP_STYLE}
          labelStyle={{ color: "hsl(var(--foreground))", fontWeight: 600 }}
        />
        <Line
          type="monotone"
          dataKey="cumulative"
          name="Cumulative"
          stroke={SAVINGS_VIOLET}
          strokeWidth={2.5}
          dot={{ r: 3, fill: SAVINGS_VIOLET, strokeWidth: 2, stroke: "white" }}
          activeDot={{ r: 5 }}
        />
      </LineChart>
    </ChartBox>
  );
}

/* ═════════════════ Top categories ═════════════════ */

function TopCategoriesList({ items, colorByName }) {
  if (!items?.length) return <Empty text="No expense categories" />;
  const max = Math.max(...items.map((i) => i.total), 1);

  return (
    <div className="space-y-3.5">
      {items.map((c, i) => {
        const color = colorByName[c.name] ?? colorFor(i);
        const widthPct = (c.total / max) * 100;
        return (
          <div key={c.name ?? i} className="space-y-1.5">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-2 font-medium">
                <span className="w-4 shrink-0 text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                <span className="truncate">{c.name}</span>
              </span>
              <span className="shrink-0 text-right tabular-nums text-muted-foreground">
                {formatCurrency(c.total)}
                <span className="ml-1.5 text-xs">({Number(c.share ?? 0).toFixed(1)}%)</span>
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${widthPct}%`, backgroundColor: color }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ═════════════════ Donut ═════════════════ */

function CategoryDonut({ data, colorByName }) {
  if (!data?.length) return <Empty text="No data in this range" />;

  const shaped = data.map((c, i) => ({
    ...c,
    fill: c.color ?? colorByName[c.name] ?? colorFor(i),
  }));
  const total = shaped.reduce((s, c) => s + c.total, 0);
  const legend = [...shaped].sort((a, b) => b.total - a.total).slice(0, 8);

  return (
    <div className="space-y-4">
      <div className="relative h-[240px] w-full sm:h-[300px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={shaped}
              dataKey="total"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius="58%"
              outerRadius="90%"
              paddingAngle={2}
              stroke="hsl(var(--background))"
              strokeWidth={2}
              labelLine={false}
              label={({ percent }) => (percent < 0.05 ? null : `${(percent * 100).toFixed(0)}%`)}
            >
              {shaped.map((c, i) => (
                <Cell key={i} fill={c.fill} />
              ))}
            </Pie>
            <Tooltip
              formatter={(v, _n, p) => [
                `${formatCurrency(v)} · ${((v / total) * 100).toFixed(1)}%`,
                p?.payload?.name,
              ]}
              contentStyle={TOOLTIP_STYLE}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="text-center">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Total</div>
            <div className="text-base font-semibold tabular-nums sm:text-lg">
              {formatCurrency(total, { compact: true })}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 text-xs min-[420px]:grid-cols-2">
        {legend.map((c) => (
          <div key={c.name} className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: c.fill }} />
              <span className="truncate text-muted-foreground">{c.name}</span>
            </span>
            <span className="shrink-0 tabular-nums">{formatCurrency(c.total, { compact: true })}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ═════════════════ Main vs sub category stacked bar ═════════════════ */

function buildStack(domainBreakdown, byCategory) {
  let groups = [];

  if (domainBreakdown?.length) {
    groups = domainBreakdown.map((d) => ({
      name: d.name,
      total: d.total,
      children: d.children ?? [],
    }));
  } else {
    const map = new Map();
    byCategory.forEach((c) => {
      const g = c.domainName ?? c.domain ?? c.parentName;
      if (!g) return;
      if (!map.has(g)) map.set(g, { name: g, total: 0, children: [] });
      const entry = map.get(g);
      entry.total += c.total;
      entry.children.push({ name: c.name, total: c.total });
    });
    groups = [...map.values()];
  }

  groups = groups.filter((g) => g.total > 0).sort((a, b) => b.total - a.total).slice(0, 8);
  if (!groups.length) return null;

  // Keep the 8 biggest sub-categories overall, fold the rest into "Other".
  const subTotals = new Map();
  groups.forEach((g) =>
    g.children.forEach((c) => subTotals.set(c.name, (subTotals.get(c.name) ?? 0) + c.total))
  );
  const topSubs = new Set(
    [...subTotals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n]) => n)
  );

  const keys = new Set();
  const rows = groups.map((g) => {
    const row = { name: g.name, total: g.total };
    let childSum = 0;
    g.children.forEach((c) => {
      const k = topSubs.has(c.name) ? c.name : "Other";
      row[k] = (row[k] ?? 0) + c.total;
      keys.add(k);
      childSum += c.total;
    });
    const rest = g.total - childSum;
    if (rest > 0.5) {
      row.Uncategorized = (row.Uncategorized ?? 0) + rest;
      keys.add("Uncategorized");
    }
    return row;
  });

  const ordered = [...keys].sort((a, b) => {
    if (a === "Other" || a === "Uncategorized") return 1;
    if (b === "Other" || b === "Uncategorized") return -1;
    return (subTotals.get(b) ?? 0) - (subTotals.get(a) ?? 0);
  });

  return { rows, keys: ordered };
}

function StackTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const items = payload.filter((p) => p.value > 0).sort((a, b) => b.value - a.value);
  const total = items.reduce((s, p) => s + p.value, 0);
  return (
    <div style={TOOLTIP_STYLE} className="max-w-[240px] text-xs">
      <div className="mb-1 flex justify-between gap-4 font-semibold">
        <span className="truncate">{label}</span>
        <span className="tabular-nums">{formatCurrency(total)}</span>
      </div>
      {items.map((p) => (
        <div key={p.dataKey} className="flex items-center justify-between gap-4">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: p.color }} />
            <span className="truncate">{p.name}</span>
          </span>
          <span className="tabular-nums">{formatCurrency(p.value)}</span>
        </div>
      ))}
    </div>
  );
}

function MainSubStack({ domainBreakdown, byCategory }) {
  const stack = useMemo(() => buildStack(domainBreakdown, byCategory), [domainBreakdown, byCategory]);
  if (!stack) return null;

  const { rows, keys } = stack;
  const keyColor = (k) =>
    k === "Other" ? "#94a3b8" : k === "Uncategorized" ? "#cbd5e1" : colorForName(k);

  return (
    <Card
      title="Main categories & sub categories"
      subtitle="Each bar is a main category, split into its sub categories"
    >
      <div style={{ height: Math.max(220, rows.length * 48 + 40) }} className="w-full dark:text-white">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={rows}
            layout="vertical"
            margin={{ top: 4, right: 8, left: 0, bottom: 0 }}
            barCategoryGap="22%"
          >
            <CartesianGrid horizontal={false} strokeDasharray="3 3" opacity={0.25} />
            <XAxis
              type="number"
              {...axisProps}
              tickFormatter={(v) => formatCurrency(v, { compact: true })}
              className="text-white"
            />
            <YAxis type="category" dataKey="name" width={84} {...axisProps} interval={0} />
            <Tooltip content={<StackTooltip />} cursor={{ fill: "hsl(var(--muted) / 0.4)" }} />
            {keys.map((k, i) => (
              <Bar
                key={k}
                dataKey={k}
                name={k}
                stackId="main"
                fill={keyColor(k)}
                radius={i === keys.length - 1 ? [0, 6, 6, 0] : 0}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px]">
        {keys.map((k) => (
          <span key={k} className="flex items-center gap-1.5 text-muted-foreground">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: keyColor(k) }} />
            {k}
          </span>
        ))}
      </div>
    </Card>
  );
}

/* ═════════════════ Category breakdown (improved) ═════════════════ */

function CategoryBreakdown({ data, colorByName }) {
  const [expanded, setExpanded] = useState(false);
  const LIMIT = 6;

  const rows = useMemo(() => {
    const sorted = [...data].sort((a, b) => b.total - a.total);
    const total = sorted.reduce((s, c) => s + c.total, 0) || 1;
    const max = sorted[0]?.total || 1;
    return sorted.map((c, i) => ({
      ...c,
      rank: i + 1,
      share: (c.total / total) * 100,
      widthPct: (c.total / max) * 100,
      fill: c.color ?? colorByName[c.name] ?? colorFor(i),
    }));
  }, [data, colorByName]);

  const visible = expanded ? rows : rows.slice(0, LIMIT);

  return (
    <div className="space-y-2">
      {visible.map((c) => (
        <div
          key={c.name}
          className="rounded-xl border border-border/60 bg-muted/20 p-2.5 sm:p-3"
        >
          <div className="flex items-center gap-2.5 sm:gap-3">
            <span
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg"
              style={{ backgroundColor: c.fill + "22", color: c.fill }}
            >
              <CategoryIcon name={c.icon ?? "Circle"} size={16} />
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-sm font-medium" title={c.name}>
                  <span className="mr-1.5 text-xs text-muted-foreground">#{c.rank}</span>
                  {c.name}
                </span>
                <span className="shrink-0 text-sm font-semibold tabular-nums">
                  {formatCurrency(c.total)}
                </span>
              </div>

              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${c.widthPct}%`, backgroundColor: c.fill }}
                />
              </div>

              <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
                <span>{c.share.toFixed(1)}% of spend</span>
                {c.count != null && (
                  <span>
                    {c.count} txn{c.count === 1 ? "" : "s"}
                    {c.count > 0 && ` · avg ${formatCurrency(c.total / c.count, { compact: true })}`}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      ))}

      {rows.length > LIMIT && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="w-full rounded-xl border border-dashed border-border/70 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/40"
        >
          {expanded ? "Show less" : `Show all ${rows.length} categories`}
        </button>
      )}
    </div>
  );
}

/* ═════════════════ Week-wise expenses ═════════════════ */

function WeeklyBars({ daily, weeklyProp }) {
  const { rows, series, weekTotals } = useMemo(() => {
    if (daily?.length) {
      const buckets = new Map(); // "y-m" -> [w1,w2,w3,w4]
      daily.forEach((d) => {
        const { y, m, d: day } = parseYMD(d.date);
        const key = `${y}-${String(m).padStart(2, "0")}`;
        if (!buckets.has(key)) buckets.set(key, [0, 0, 0, 0]);
        buckets.get(key)[weekOfMonth(day) - 1] += d.expense ?? 0;
      });
      const keys = [...buckets.keys()].sort().slice(-6); // up to 6 most recent months
      const series = keys.map((k) => {
        const [y, m] = k.split("-").map(Number);
        return { key: k, label: `${MONTHS[m - 1]} ${String(y).slice(2)}` };
      });
      const rows = [1, 2, 3, 4].map((w) => {
        const row = { label: `Week ${w}` };
        keys.forEach((k) => (row[k] = buckets.get(k)[w - 1]));
        return row;
      });
      const weekTotals = [1, 2, 3, 4].map((w) =>
        keys.reduce((s, k) => s + buckets.get(k)[w - 1], 0)
      );
      return { rows, series, weekTotals };
    }

    const rows = (weeklyProp ?? []).map((w) => ({
      label: `Week ${w.week}`,
      total: w.expense ?? w.total ?? 0,
    }));
    return {
      rows,
      series: [{ key: "total", label: "Expense" }],
      weekTotals: rows.map((r) => r.total),
    };
  }, [daily, weeklyProp]);

  if (!rows.length) return <Empty text="No weekly data" />;

  const multi = series.length > 1;
  const grand = weekTotals.reduce((s, v) => s + v, 0) || 1;
  const peakIdx = weekTotals.indexOf(Math.max(...weekTotals));

  return (
    <div className="space-y-3">
      <ChartBox className="h-[230px] sm:h-[270px]">
        <BarChart data={rows} margin={{ top: 8, right: 4, left: -8, bottom: 0 }} barCategoryGap="20%">
          <CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.25} />
          <XAxis dataKey="label" {...axisProps} />
          <YAxis width={48} {...axisProps} tickFormatter={(v) => formatCurrency(v, { compact: true })} />
          <Tooltip
            formatter={(v) => formatCurrency(v)}
            contentStyle={TOOLTIP_STYLE}
            labelStyle={{ color: "hsl(var(--foreground))", fontWeight: 600 }}
            cursor={{ fill: "hsl(var(--muted) / 0.4)" }}
          />
          {multi && <Legend wrapperStyle={{ fontSize: 11 }} iconType="circle" />}
          {series.map((s, i) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.label}
              fill={multi ? colorFor(i) : EXPENSE_RED}
              radius={[6, 6, 0, 0]}
              maxBarSize={multi ? 22 : 56}
            />
          ))}
        </BarChart>
      </ChartBox>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {weekTotals.map((t, i) => (
          <MiniStat
            key={i}
            label={`Week ${i + 1}`}
            value={formatCurrency(t, { compact: true })}
            sub={`${((t / grand) * 100).toFixed(0)}% of spend${i === peakIdx && t > 0 ? " · highest" : ""}`}
            valueClass={i === peakIdx && t > 0 ? "text-rose-500" : undefined}
          />
        ))}
      </div>
    </div>
  );
}

/* ═════════════════ Day-wise expenses ═════════════════ */

function DailyBars({ daily }) {
  const { rows, avg, peak, total, zeroDays, singleMonth } = useMemo(() => {
    const parsed = daily
      .map((d) => ({ ...parseYMD(d.date), expense: d.expense ?? 0 }))
      .sort((a, b) => a.y - b.y || a.m - b.m || a.d - b.d);

    const months = new Set(parsed.map((p) => `${p.y}-${p.m}`));
    const singleMonth = months.size === 1;
    let rows;

    if (singleMonth) {
      const { y, m } = parsed[0];
      const byDay = new Map(parsed.map((p) => [p.d, p.expense]));
      rows = Array.from({ length: daysInMonth(y, m) }, (_, i) => ({
        label: String(i + 1),
        full: `${i + 1} ${MONTHS[m - 1]} ${y}`,
        expense: byDay.get(i + 1) ?? 0,
      }));
    } else {
      rows = parsed.map((p) => ({
        label: `${p.d} ${MONTHS[p.m - 1]}`,
        full: `${p.d} ${MONTHS[p.m - 1]} ${p.y}`,
        expense: p.expense,
      }));
    }

    const total = rows.reduce((s, r) => s + r.expense, 0);
    const peak = rows.reduce((a, b) => (b.expense > a.expense ? b : a), rows[0]);
    return {
      rows,
      total,
      avg: rows.length ? total / rows.length : 0,
      peak,
      zeroDays: rows.filter((r) => r.expense === 0).length,
      singleMonth,
    };
  }, [daily]);

  if (!rows.length) return <Empty text="No daily data" />;

  return (
    <div className="space-y-3">
      <ChartBox className="h-[230px] sm:h-[280px]">
        <BarChart data={rows} margin={{ top: 8, right: 4, left: -8, bottom: 0 }} barCategoryGap="12%">
          <CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.25} />
          <XAxis
            dataKey="label"
            {...axisProps}
            interval="preserveStartEnd"
            minTickGap={singleMonth ? 8 : 24}
            label={
              singleMonth
                ? { value: "Day of month", position: "insideBottom", offset: -2, fontSize: 10, fill: "hsl(var(--muted-foreground))" }
                : undefined
            }
            height={singleMonth ? 34 : 24}
          />
          <YAxis width={48} {...axisProps} tickFormatter={(v) => formatCurrency(v, { compact: true })} />
          <Tooltip
            formatter={(v) => [formatCurrency(v), "Expense"]}
            labelFormatter={(_l, p) => p?.[0]?.payload?.full ?? _l}
            contentStyle={TOOLTIP_STYLE}
            labelStyle={{ color: "hsl(var(--foreground))", fontWeight: 600 }}
            cursor={{ fill: "hsl(var(--muted) / 0.4)" }}
          />
          <ReferenceLine
            y={avg}
            stroke={AMBER}
            strokeDasharray="4 4"
            label={{ value: "avg", position: "right", fontSize: 10, fill: AMBER }}
          />
          <Bar dataKey="expense" radius={[4, 4, 0, 0]} maxBarSize={22}>
            {rows.map((r, i) => (
              <Cell key={i} fill={r === peak && r.expense > 0 ? "#be123c" : EXPENSE_RED} fillOpacity={r.expense === 0 ? 0.25 : 1} />
            ))}
          </Bar>
        </BarChart>
      </ChartBox>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <MiniStat label="Total" value={formatCurrency(total, { compact: true })} />
        <MiniStat label="Daily average" value={formatCurrency(avg, { compact: true })} />
        <MiniStat label="Highest day" value={formatCurrency(peak?.expense ?? 0, { compact: true })} sub={peak?.full} valueClass="text-rose-500" />
        <MiniStat label="No-spend days" value={String(zeroDays)} sub={`of ${rows.length} days`} valueClass="text-emerald-500" />
      </div>
    </div>
  );
}

/* ═════════════════ Weekday pattern ═════════════════ */

function WeekdayBars({ data }) {
  const shaped = data.map((d) => ({ ...d, label: d.weekday.slice(0, 3) }));
  const maxVal = Math.max(...shaped.map((d) => d.expense), 0);

  return (
    <ChartBox className="h-[210px] sm:h-[240px]">
      <BarChart data={shaped} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.25} />
        <XAxis dataKey="label" {...axisProps} />
        <YAxis width={48} {...axisProps} tickFormatter={(v) => formatCurrency(v, { compact: true })} />
        <Tooltip
          formatter={(v) => [formatCurrency(v), "Expense"]}
          contentStyle={TOOLTIP_STYLE}
          cursor={{ fill: "hsl(var(--muted) / 0.4)" }}
        />
        <Bar dataKey="expense" radius={[6, 6, 0, 0]} maxBarSize={40}>
          {shaped.map((d, i) => (
            <Cell key={i} fill={d.expense === maxVal && maxVal > 0 ? "#be123c" : EXPENSE_RED} fillOpacity={d.expense === maxVal ? 1 : 0.7} />
          ))}
        </Bar>
      </BarChart>
    </ChartBox>
  );
}

/* ═════════════════ Domain split ═════════════════ */

function DomainSplit({ data, colorByName }) {
  const max = Math.max(...data.map((d) => Math.max(d.income, d.expense)), 1);

  return (
    <div className="grid gap-3 md:grid-cols-2">
      {data.map((d) => {
        const color = d.color ?? colorByName[d.name] ?? colorFor(0);
        const incomePct = (d.income / max) * 100;
        const expensePct = (d.expense / max) * 100;

        return (
          <div key={d.id} className="rounded-xl border border-border/60 bg-muted/20 p-3">
            <div className="flex items-center gap-2">
              <span
                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg"
                style={{ backgroundColor: color + "20", color }}
              >
                <CategoryIcon name={d.icon ?? "Circle"} size={14} />
              </span>
              <span className="flex-1 truncate text-sm font-semibold">{d.name}</span>
            </div>

            <div className="mt-3 space-y-2">
              {d.income > 0 && (
                <div>
                  <div className="mb-1 flex justify-between text-[11px]">
                    <span className={tone.income.text}>Income</span>
                    <span className="font-medium tabular-nums">+{formatCurrency(d.income)}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-emerald-500 transition-all duration-500" style={{ width: `${incomePct}%` }} />
                  </div>
                </div>
              )}
              {d.expense > 0 && (
                <div>
                  <div className="mb-1 flex justify-between text-[11px]">
                    <span className={tone.expense.text}>Expense</span>
                    <span className="font-medium tabular-nums">−{formatCurrency(d.expense)}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-red-500 transition-all duration-500" style={{ width: `${expensePct}%` }} />
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}