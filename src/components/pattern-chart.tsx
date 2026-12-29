"use client";

import { useEffect, useRef } from "react";
import {
  CandlestickSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type SeriesMarker,
  type UTCTimestamp,
} from "lightweight-charts";

import type { PatternEvent } from "@/lib/low-triangle";

/**
 * 패턴 사례 차트 — 스냅샷에 실린 캔들 위에 상단(H1)·높아진 저점(L2)·급락 저점(L) 선과
 * 저점·탐지·결판 시점을 찍는다 (REQ-0120). 캔들을 새로 받지 않는다.
 */
export function PatternChart({ event, height = 360 }: { event: PatternEvent; height?: number }) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !event.candles) return;

    const chart = createChart(host, {
      height,
      autoSize: true,
      layout: { background: { color: "transparent" }, textColor: "#8b8f98", attributionLogo: false },
      grid: {
        vertLines: { color: "rgba(128,128,128,0.12)" },
        horzLines: { color: "rgba(128,128,128,0.12)" },
      },
      timeScale: { timeVisible: true, secondsVisible: false, borderColor: "rgba(128,128,128,0.25)" },
      rightPriceScale: { borderColor: "rgba(128,128,128,0.25)" },
    });
    const series = chart.addSeries(CandlestickSeries, {
      upColor: "#26a69a",
      downColor: "#ef5350",
      wickUpColor: "#26a69a",
      wickDownColor: "#ef5350",
      borderVisible: false,
      priceLineVisible: false,
      lastValueVisible: false,
    });
    series.setData(
      event.candles.map(([t, o, h, l, c]) => ({
        time: t as UTCTimestamp,
        open: o,
        high: h,
        low: l,
        close: c,
      })),
    );

    const line = (price: number, title: string, color: string) =>
      series.createPriceLine({ price, title, color, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true });
    line(event.H1, "상단", "#f0a020");
    line(event.L2, "높아진 저점", "#5b8def");
    line(event.L, "급락 저점", "#8b8f98");

    const at = (ms: number) => (ms / 1000) as UTCTimestamp;
    const markers: SeriesMarker<UTCTimestamp>[] = [
      { time: at(event.tL), position: "belowBar", color: "#8b8f98", shape: "arrowUp", text: "저점" },
      { time: at(event.tH1), position: "aboveBar", color: "#f0a020", shape: "arrowDown", text: "반등 고점" },
      { time: at(event.tL2), position: "belowBar", color: "#5b8def", shape: "arrowUp", text: "높아진 저점" },
      { time: at(event.tT), position: "aboveBar", color: "#c084fc", shape: "circle", text: "탐지" },
    ];
    if (event.tRes !== null) {
      markers.push(
        event.first === "up"
          ? { time: at(event.tRes), position: "belowBar", color: "#26a69a", shape: "arrowUp", text: "상방 돌파" }
          : { time: at(event.tRes), position: "aboveBar", color: "#ef5350", shape: "arrowDown", text: "하방 이탈" },
      );
    }
    createSeriesMarkers(series, markers.sort((a, b) => a.time - b.time));
    chart.timeScale().fitContent();

    return () => chart.remove();
  }, [event, height]);

  return <div ref={hostRef} style={{ height }} className="w-full" />;
}
