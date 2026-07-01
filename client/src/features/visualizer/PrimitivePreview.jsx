import { useState, useEffect } from "react";

/**
 * PrimitivePreview
 *
 * Renders a live React preview of each graphic primitive type.
 * This matches the visual design of primitive.renderer.js (server-side SVG)
 * so what you see in the dashboard is what gets rendered into the video.
 *
 * Design language: dark documentary aesthetic
 *   Background: #0a0a0a
 *   Accent: #f59e0b (amber)
 *   Text: white / #a3a3a3
 */

// ─── Stat Card Preview ────────────────────────────────────────────────────────

function StatCardPreview({ data }) {
  const { label = "", value = 0, suffix = "" } = data;
  const [count, setCount] = useState(0);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    // Small delay before starting so the card is visible first
    const startDelay = setTimeout(() => setStarted(true), 200);
    return () => clearTimeout(startDelay);
  }, [value]);

  useEffect(() => {
    if (!started) return;
    setCount(0);

    const end = Number(value);
    const duration = 2000; // 2 seconds total
    const frameRate = 60;
    const totalFrames = (duration / 1000) * frameRate;
    let frame = 0;

    // Ease-out cubic: starts fast, slows down at the end
    const easeOut = (t) => 1 - Math.pow(1 - t, 3);

    const timer = setInterval(() => {
      frame++;
      const progress = Math.min(frame / totalFrames, 1);
      const eased = easeOut(progress);
      setCount(Math.round(eased * end));
      if (frame >= totalFrames) clearInterval(timer);
    }, 1000 / frameRate);

    return () => clearInterval(timer);
  }, [started, value]);

  const formatted = count.toLocaleString("en-US");

  return (
    <div className="w-full h-full flex flex-col items-center justify-center p-6 text-white">
      {/* Accent bar */}
      <div
        className="w-10 h-1 rounded-full mb-4"
        style={{ backgroundColor: "#f59e0b" }}
      />

      {/* Label */}
      <p
        className="text-[10px] font-bold tracking-[0.25em] mb-3 text-center uppercase"
        style={{ color: "#f59e0b" }}
      >
        {label}
      </p>

      {/* Number */}
      <p
        className="font-black leading-none text-center"
        style={{ fontSize: "clamp(2.5rem, 8vw, 5rem)" }}
      >
        {formatted}
      </p>

      {/* Suffix */}
      {suffix && (
        <p
          className="text-xs font-light tracking-widest mt-2 uppercase"
          style={{ color: "#a3a3a3" }}
        >
          {suffix}
        </p>
      )}
    </div>
  );
}

// ─── Comparison Chart Preview ─────────────────────────────────────────────────

function ComparisonChartPreview({ data }) {
  const { title = "", metricLabel = "", entities = [] } = data;
  const maxValue = Math.max(...entities.map((e) => Number(e.value) || 0), 1);
  const BAR_COLOURS = ["#f59e0b", "#3b82f6", "#10b981", "#ef4444"];

  return (
    <div className="w-full h-full flex flex-col justify-center p-5 text-white">
      <p className="text-sm font-bold mb-0.5 truncate">{title}</p>
      {metricLabel && (
        <p className="text-[10px] mb-3" style={{ color: "#a3a3a3" }}>
          {metricLabel}
        </p>
      )}
      <div className="space-y-3">
        {entities.slice(0, 4).map((entity, i) => {
          const pct = (Number(entity.value) / maxValue) * 100;
          const color = entity.color || BAR_COLOURS[i % BAR_COLOURS.length];
          return (
            <div key={i}>
              <div className="flex justify-between text-xs font-semibold mb-1">
                <span className="truncate">{entity.name}</span>
                <span>{entity.value}</span>
              </div>
              <div
                className="w-full h-2.5 rounded-full"
                style={{ backgroundColor: "#262626" }}
              >
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{ width: `${pct}%`, backgroundColor: color }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Quote Card Preview ───────────────────────────────────────────────────────

function QuoteCardPreview({ data }) {
  const { quote = "", author = "" } = data;

  return (
    <div className="w-full h-full flex flex-col justify-center p-5 text-white relative">
      {/* Big quotation mark */}
      <span
        className="absolute top-2 left-3 text-5xl font-black leading-none select-none"
        style={{ color: "#f59e0b", opacity: 0.15 }}
      >
        "
      </span>
      {/* Accent left bar */}
      <div
        className="absolute left-4 top-6 bottom-6 w-0.5 rounded-full"
        style={{ backgroundColor: "#f59e0b" }}
      />

      <div className="pl-6">
        <p className="text-sm font-light italic leading-relaxed line-clamp-5">
          "{quote}"
        </p>
        {author && (
          <>
            <div
              className="w-8 h-px mt-3 mb-2"
              style={{ backgroundColor: "#262626" }}
            />
            <p
              className="text-[10px] font-semibold tracking-widest uppercase"
              style={{ color: "#f59e0b" }}
            >
              {author}
            </p>
          </>
        )}
      </div>
    </div>
  );
}

// ─── Timeline Card Preview ────────────────────────────────────────────────────

function TimelineCardPreview({ data }) {
  const { year = "", event = "", detail = "" } = data;

  return (
    <div className="w-full h-full flex flex-col items-center justify-center p-5 text-white">
      {/* Timeline dot */}
      <div className="flex items-center gap-0 mb-3 w-full">
        <div className="flex-1 h-px" style={{ backgroundColor: "#262626" }} />
        <div
          className="w-3 h-3 rounded-full mx-2 ring-2 ring-offset-1 ring-offset-[#0a0a0a]"
          style={{ backgroundColor: "#f59e0b", ringColor: "#f59e0b" }}
        />
        <div className="flex-1 h-px" style={{ backgroundColor: "#262626" }} />
      </div>

      {/* Year */}
      <p
        className="font-black leading-none mb-2"
        style={{ fontSize: "clamp(2rem, 6vw, 3.5rem)", color: "#f59e0b" }}
      >
        {year}
      </p>

      {/* Event */}
      <p className="text-sm font-bold text-center leading-snug mb-1">{event}</p>

      {/* Detail */}
      {detail && (
        <p
          className="text-[11px] text-center leading-relaxed line-clamp-2"
          style={{ color: "#a3a3a3" }}
        >
          {detail}
        </p>
      )}
    </div>
  );
}

// ─── Image Pan Preview ────────────────────────────────────────────────────────

function ImagePanPreview() {
  return (
    <div className="w-full h-full flex flex-col items-center justify-center p-4 text-white">
      <div className="text-2xl mb-2">🎞️</div>
      <p className="text-xs font-medium mb-1">Ken Burns Effect</p>
      <p className="text-[10px] text-center" style={{ color: "#a3a3a3" }}>
        Historical image with slow zoom/pan
      </p>
      <p className="text-[10px] text-center mt-1" style={{ color: "#f59e0b" }}>
        Wikimedia Commons source
      </p>
    </div>
  );
}

// ─── Stock Preview ────────────────────────────────────────────────────────────

function StockPreview({ fallbackQuery }) {
  return (
    <div className="w-full h-full flex flex-col items-center justify-center p-4 text-white">
      <div className="text-2xl mb-2">🎬</div>
      <p className="text-xs font-medium mb-1">Stock Footage</p>
      {fallbackQuery && (
        <p
          className="text-[10px] text-center px-2 py-1 rounded"
          style={{ color: "#f59e0b", backgroundColor: "#1a1a1a" }}
        >
          "{fallbackQuery}"
        </p>
      )}
    </div>
  );
}

// ─── Main dispatcher ──────────────────────────────────────────────────────────

/**
 * PrimitivePreview
 *
 * @param {Object} visualContract - scene.visualContract from the server
 * @param {string} className      - optional additional classes
 */
export function PrimitivePreview({ visualContract, className = "" }) {
  if (!visualContract) return null;

  const { visualPrimitive, componentData, assetFallback } = visualContract;

  const baseClass = `rounded-lg overflow-hidden ${className}`;
  const dark = { backgroundColor: "#0a0a0a" };

  const renderInner = () => {
    switch (visualPrimitive) {
      case "stat_card":
        return componentData ? (
          <StatCardPreview key={componentData.value} data={componentData} />
        ) : (
          <StockPreview fallbackQuery={assetFallback?.searchKeywords} />
        );

      case "comparison_chart":
        return componentData ? (
          <ComparisonChartPreview data={componentData} />
        ) : (
          <StockPreview fallbackQuery={assetFallback?.searchKeywords} />
        );

      case "quote_card":
        return componentData ? (
          <QuoteCardPreview data={componentData} />
        ) : (
          <StockPreview fallbackQuery={assetFallback?.searchKeywords} />
        );

      case "timeline_card":
        return componentData ? (
          <TimelineCardPreview data={componentData} />
        ) : (
          <StockPreview fallbackQuery={assetFallback?.searchKeywords} />
        );

      case "image_pan":
        return <ImagePanPreview />;

      default:
        return <StockPreview fallbackQuery={assetFallback?.searchKeywords} />;
    }
  };

  return (
    <div className={baseClass} style={{ ...dark, minHeight: "120px" }}>
      {renderInner()}
    </div>
  );
}
