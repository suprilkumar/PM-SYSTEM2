// src/app/api/finance/reports/route.js
import { unstable_cache } from "next/cache";
import { withAuth } from "@/core/api/handler";
import { okCached } from "@/core/api/response";
import { prisma } from "@/core/db/client"; // NEW
import { transactionQueries, categoryQueries } from "@/modules/finance/lib/queries";
import { resolveRange } from "@/modules/finance/lib/dates";

/**
 * NEW: daily expense totals, grouped by calendar day in IST.
 * `date` is stored as UTC (timestamp without tz), so convert UTC -> IST first.
 * Always expense-only, because the day/week charts are expense charts.
 */
async function dailyExpenseRaw({ userId, from, to }) {
  return prisma.$queryRaw`
    SELECT
      to_char((((date AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')::date), 'YYYY-MM-DD') AS day,
      SUM(amount)::float AS expense,
      COUNT(*)::int AS count
    FROM finance_transactions
    WHERE "userId" = ${userId}
      AND "deletedAt" IS NULL
      AND type = 'expense'
      AND date >= ${from}
      AND date <= ${to}
    GROUP BY 1
    ORDER BY 1 ASC
  `;
}

/** NEW: transaction count per leaf category (for "N txns · avg ₹X" in the UI). */
async function categoryCountsRaw({ userId, from, to, type }) {
  return prisma.$queryRaw`
    SELECT "categoryId", COUNT(*)::int AS count
    FROM finance_transactions
    WHERE "userId" = ${userId}
      AND "deletedAt" IS NULL
      AND type = ${type}
      AND date >= ${from}
      AND date <= ${to}
    GROUP BY "categoryId"
  `;
}

function makeReportsLoader(userId, fromISO, toISO, type) {
  return unstable_cache(
    async () => {
      const from = new Date(fromISO);
      const to = new Date(toISO);
      const catType = type ?? "expense";

      const [
        summaryRaw,
        byCategoryRaw,
        byDomainRaw,
        trendRaw,
        weekdayRaw,
        categories,
        dailyRaw,        // NEW
        categoryCounts,  // NEW
      ] = await Promise.all([
        transactionQueries.aggregateSummary({ userId, from, to, type }),
        transactionQueries.aggregateByCategory({ userId, from, to, type: catType }),
        transactionQueries.aggregateByDomain({ userId, from, to, type }),
        transactionQueries.trendRaw({ userId, from, to, type }),
        transactionQueries.weekdayRaw({ userId, from, to, type }),
        categoryQueries.list({ userId }),
        dailyExpenseRaw({ userId, from, to }),
        categoryCountsRaw({ userId, from, to, type: catType }),
      ]);

      const totalIncome = Number(
        summaryRaw.find((r) => r.type === "income")?._sum?.amount ?? 0
      );
      const totalExpense = Number(
        summaryRaw.find((r) => r.type === "expense")?._sum?.amount ?? 0
      );
      const netSavings = totalIncome - totalExpense;
      const savingsRate = totalIncome > 0 ? (netSavings / totalIncome) * 100 : 0;

      const catMap = new Map(categories.map((c) => [c.id, c]));
      const countMap = new Map(categoryCounts.map((r) => [r.categoryId, Number(r.count)]));

      const weekday = weekdayRaw.map((row) => ({
        weekday: row.weekday,
        expense: Number(row.total),
      }));

      // ── By category (leaf) ──
      // NEW: adds `count`, `domainId`, `domainName`
      const byCategoryTotal = byCategoryRaw.reduce(
        (s, r) => s + Number(r._sum.amount ?? 0),
        0
      );
      const byCategory = byCategoryRaw
        .map((row) => {
          const cat = catMap.get(row.categoryId);
          const parent = cat?.parentId ? catMap.get(cat.parentId) : null;
          const domain = parent ?? cat; // root category is its own domain
          const total = Number(row._sum.amount ?? 0);
          return {
            categoryId: row.categoryId,
            name: cat?.name ?? "Unknown",
            icon: cat?.icon ?? "Circle",
            color: cat?.color ?? "#64748b",
            total,
            count: countMap.get(row.categoryId) ?? 0,
            domainId: domain?.id ?? null,
            domainName: domain?.name ?? "Uncategorized",
            percentage: byCategoryTotal > 0 ? (total / byCategoryTotal) * 100 : 0,
          };
        })
        .filter((c) => c.total > 0)
        .sort((a, b) => b.total - a.total);

      // ── NEW: main category -> sub categories (for the stacked bar) ──
      const domainMap = new Map();
      for (const c of byCategory) {
        const key = c.domainId ?? "none";
        if (!domainMap.has(key)) {
          const d = c.domainId ? catMap.get(c.domainId) : null;
          domainMap.set(key, {
            id: key,
            name: c.domainName,
            color: d?.color ?? "#64748b",
            total: 0,
            children: [],
          });
        }
        const entry = domainMap.get(key);
        entry.total += c.total;
        entry.children.push({
          // a transaction logged directly on the main category has no sub category
          name: c.categoryId === c.domainId ? "General" : c.name,
          total: c.total,
        });
      }
      const domainBreakdown = Array.from(domainMap.values()).sort(
        (a, b) => b.total - a.total
      );

      // ── By domain (parent, or self if root) ──
      const domainTotals = new Map();
      for (const row of byDomainRaw) {
        if (!domainTotals.has(row.domainId)) {
          domainTotals.set(row.domainId, { income: 0, expense: 0 });
        }
        const entry = domainTotals.get(row.domainId);
        entry[row.type] = (entry[row.type] ?? 0) + Number(row[row.type] ?? 0);
      }

      const byDomain = Array.from(domainTotals.entries())
        .map(([id, totals]) => {
          const cat = catMap.get(id);
          return {
            id,
            name: cat?.name ?? "Uncategorized",
            color: cat?.color ?? "#64748b",
            icon: cat?.icon ?? "Circle",
            income: totals.income,
            expense: totals.expense,
          };
        })
        .filter((d) => d.income > 0 || d.expense > 0)
        .sort((a, b) => b.expense + b.income - (a.expense + a.income));

      // ── Trend ──
      const periodMap = new Map();
      for (const row of trendRaw) {
        if (!periodMap.has(row.period)) {
          periodMap.set(row.period, { period: row.period, income: 0, expense: 0 });
        }
        periodMap.get(row.period)[row.type] = Number(row.total);
      }
      const trend = Array.from(periodMap.values())
        .sort((a, b) => a.period.localeCompare(b.period))
        .map((t) => ({ ...t, savings: t.income - t.expense }));

      // ── Top categories ──
      const topCategories = byCategory.slice(0, 5).map((c) => ({
        name: c.name,
        total: c.total,
        share: c.percentage,
      }));

      // ── NEW: daily (UI derives the week-wise chart from this) ──
      const daily = dailyRaw.map((r) => ({
        date: r.day,
        expense: Number(r.expense),
        count: Number(r.count),
      }));

      return {
        summary: { totalIncome, totalExpense, netSavings, savingsRate },
        byCategory,
        byDomain,
        trend,
        topCategories,
        weekday,
        domainBreakdown, // NEW
        daily,           // NEW
      };
    },
    [`finance-reports-${userId}-${fromISO}-${toISO}-${type ?? "all"}`],
    {
      revalidate: 60,
      tags: [`finance-${userId}`],
    }
  );
}

export const GET = withAuth(async (req, _ctx, user) => {
  const { searchParams } = new URL(req.url);
  const preset = searchParams.get("range") ?? "this-month";
  const fromStr = searchParams.get("from");
  const toStr = searchParams.get("to");
  const typeFilter = searchParams.get("type") || null;

  let range;
  if (fromStr && toStr) {
    range = { from: new Date(fromStr), to: new Date(toStr) };
  } else {
    range = resolveRange({ preset });
  }

  const payload = await makeReportsLoader(
    user.id,
    range.from.toISOString(),
    range.to.toISOString(),
    typeFilter
  )();

  return okCached(
    { range: { from: range.from, to: range.to, granularity: preset }, ...payload },
    { seconds: 30 }
  );
});