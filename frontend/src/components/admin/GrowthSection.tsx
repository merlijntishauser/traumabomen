import * as d3 from "d3";
import { useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { GrowthPoint } from "../../types/api";

function GrowthChart({ points }: { points: GrowthPoint[] }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const dateFormat = useMemo(
    () => new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }),
    [locale],
  );
  const last = points[points.length - 1];
  const label = last
    ? t("admin.growthChartLabel", { total: last.total, date: last.date })
    : t("admin.userGrowth");

  useEffect(() => {
    const el = svgRef.current;
    if (!el || points.length === 0) return;

    function draw() {
      if (!el) return;
      const svg = d3.select(el);
      svg.selectAll("*").remove();

      const margin = { top: 16, right: 16, bottom: 28, left: 44 };
      const width = el.clientWidth;
      const height = 200;

      const data = points.map((p) => ({ date: new Date(p.date), total: p.total }));

      const x = d3
        .scaleTime()
        .domain(d3.extent(data, (d) => d.date) as [Date, Date])
        .range([margin.left, width - margin.right]);

      const y = d3
        .scaleLinear()
        .domain([0, d3.max(data, (d) => d.total) as number])
        .nice()
        .range([height - margin.bottom, margin.top]);

      const line = d3
        .line<(typeof data)[0]>()
        .x((d) => x(d.date))
        .y((d) => y(d.total))
        .curve(d3.curveMonotoneX);

      const area = d3
        .area<(typeof data)[0]>()
        .x((d) => x(d.date))
        .y0(height - margin.bottom)
        .y1((d) => y(d.total))
        .curve(d3.curveMonotoneX);

      // Area fill
      svg.append("path").datum(data).attr("fill", "rgba(45, 138, 94, 0.12)").attr("d", area);

      // Line
      svg
        .append("path")
        .datum(data)
        .attr("fill", "none")
        .attr("stroke", "var(--color-accent)")
        .attr("stroke-width", 2)
        .attr("d", line);

      // X axis
      svg
        .append("g")
        .attr("transform", `translate(0,${height - margin.bottom})`)
        .call(
          d3
            .axisBottom(x)
            .ticks(Math.min(data.length, 6))
            .tickFormat(((d: Date | d3.NumberValue) => dateFormat.format(d as Date)) as (
              d: Date | d3.NumberValue,
            ) => string),
        )
        .call((g) => g.select(".domain").attr("stroke", "var(--color-border-primary)"))
        .call((g) =>
          g.selectAll(".tick text").attr("fill", "var(--color-text-muted)").attr("font-size", "11"),
        )
        .call((g) => g.selectAll(".tick line").attr("stroke", "var(--color-border-secondary)"));

      // Y axis
      svg
        .append("g")
        .attr("transform", `translate(${margin.left},0)`)
        .call(d3.axisLeft(y).ticks(4))
        .call((g) => g.select(".domain").attr("stroke", "var(--color-border-primary)"))
        .call((g) =>
          g.selectAll(".tick text").attr("fill", "var(--color-text-muted)").attr("font-size", "11"),
        )
        .call((g) => g.selectAll(".tick line").attr("stroke", "var(--color-border-secondary)"));
    }

    draw();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(draw);
    observer.observe(el);
    return () => observer.disconnect();
  }, [points, dateFormat]);

  if (points.length === 0) {
    return <div className="admin-cohort-empty">{t("admin.noGrowthData")}</div>;
  }

  return <svg ref={svgRef} className="admin-growth-svg" role="img" aria-label={label} />;
}

export function GrowthSection({ points }: { points: GrowthPoint[] }) {
  const { t } = useTranslation();

  return (
    <section>
      <div className="admin-section__title">{t("admin.userGrowth")}</div>
      <GrowthChart points={points} />
    </section>
  );
}
