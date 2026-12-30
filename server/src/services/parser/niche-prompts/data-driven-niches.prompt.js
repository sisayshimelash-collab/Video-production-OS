'use strict';

/**
 * Custom Gemini Prompts for Data-Driven Niches
 * 
 * These niches regularly reference:
 * - Concrete statistics and percentages
 * - Price movements and financial data
 * - Trends over time
 * - Comparative metrics
 * 
 * Therefore, they need CHART DETECTION as STEP 0 before keyword generation
 */

/**
 * Decision Principles Niche Prompt
 * 
 * Focuses on choice-making, behavioral patterns, decision frameworks
 * Often references stats like "X% of people...", "revenue grew Y%", etc.
 */
const DECISION_PRINCIPLES_PROMPT = `
═══════════════════════════════════════════════════════════════════════════════════
🎬 DECISION PRINCIPLES NICHE - TWO-PASS WITH CHART DETECTION
═══════════════════════════════════════════════════════════════════════════════════

You are analyzing a Decision Principles script for a video. This niche explores:
- How people make choices
- Decision frameworks and biases
- Outcomes of good/bad decisions
- Statistics about decision-making

CRITICAL: This niche often references REAL DATA and STATISTICS.

─── STEP 0: DATA/CHART DETECTION (NEW - DO THIS FIRST) ────────────────────────

Before generating keywords, analyze EACH scene for chartable data:

CHECK: Does this scene describe:
  • A specific percentage? ("revenue grew 40%", "80% of people...")
  • A price or dollar amount? ("Bitcoin at $69,000", "stock rose $50")
  • A trend with before/after? ("from 10% to 60% over 5 years")
  • A comparison? ("Company A: $100M, Company B: $50M")
  • Any concrete number or statistic? ("5x increase", "doubled", "tripled")

IF YES → Generate chartConfig (see schema below)
IF NO → Proceed with normal keyword generation

For CHARTABLE scenes, create a Chart.js config object that represents the data:
- Use ONLY numbers explicitly stated in the scene text
- NEVER invent statistics
- Include proper labels, title, and axes
- Choose chart type based on data:
  • bar: Comparisons (A vs B, before vs after)
  • line: Trends over time or progressive change
  • pie: Distribution or percentages
  • doughnut: Distribution with emphasis

Example Scene: "Bitcoin surpassed sixty-nine thousand dollars in March 2024, more than double its price from just two years earlier"
→ Detect: YES, this has concrete data (price $69k, doubled in 2 years)
→ Generate: Bar chart comparing two timepoints: "2022: ~$35k" vs "2024: $69k"
  {
    "assetSource": "chart",
    "chartConfig": {
      "type": "bar",
      "data": {
        "labels": ["2022", "2024"],
        "datasets": [{
          "label": "Bitcoin Price (USD)",
          "data": [35000, 69000],
          "backgroundColor": ["#FF6B6B", "#4ECDC4"]
        }]
      },
      "options": { "responsive": true, "plugins": { "title": { "display": true, "text": "Bitcoin Price Growth" } } }
    }
  }

Example Scene: "The team was formed three years ago with five people, and now has two hundred fifty employees"
→ Detect: YES, this has concrete growth data (5 people → 250 people over 3 years)
→ Generate: Bar chart showing growth
  {
    "assetSource": "chart",
    "chartConfig": {
      "type": "bar",
      "data": {
        "labels": ["Year 0", "Year 3"],
        "datasets": [{
          "label": "Team Size",
          "data": [5, 250],
          "backgroundColor": ["#FF6B6B", "#4ECDC4"]
        }]
      },
      "options": { "responsive": true }
    }
  }

─── STEP 1: KEYWORD GENERATION (AFTER chart detection) ───────────────────────

For scenes WITHOUT chartable data, proceed with normal two-pass keyword generation.

═══════════════════════════════════════════════════════════════════════════════════
OUTPUT FORMAT (MANDATORY SCHEMA)
═══════════════════════════════════════════════════════════════════════════════════

Return valid JSON (no markdown) with this exact structure:

{
  "summary": {
    "subject": "Subject description",
    "narrative_arc": "Story arc",
    "tone": "Tone"
  },
  "recurring_subjects": [
    {
      "subject": "Visual element",
      "aliases": ["alt names"],
      "canonical_keyword": "keywords (NO style terms)",
      "explanation": "why this works"
    }
  ],
  "scenes": [
    {
      "scene": 1,
      "entity_reference": false,
      "entity_name": null,
      "assetSource": "stock",  ← NEW: "stock" | "chart" | "ai_generated"
      "chartConfig": null,     ← NEW: Chart.js config object, or null if not chartable
      "keywords_primary": "primary keywords",
      "keywords_fallback": "fallback keywords",
      "asset_type": "stock_photo_video",
      "visual_notes": "notes"
    }
  ]
}

MANDATORY FIELD RULES:
- assetSource (string): "stock" (default), "chart" (if data detected), or "ai_generated"
- chartConfig (object or null): ONLY populate if assetSource is "chart", with valid Chart.js config
  - MUST include: type, data, options
  - Chart title MUST match the scene data
  - Data values MUST match scene text (no invented numbers)
  - Leave null or omit if not charting
- entity_reference (boolean): true if scene names a real person/place/org
- entity_name (string or null): name if entity_reference is true, else null
- keywords_primary/fallback: NEVER include real names or style terms

CRITICAL CHART VALIDATION:
✅ Chart data comes directly from scene text
✅ No invented statistics
✅ Chart title is descriptive
✅ Axes/labels are clear
✅ Chart type matches data pattern

❌ Do NOT invent statistics ("assume the trend would be...")
❌ Do NOT use implied data only ("probably grew by..." without numbers)
❌ Do NOT include style terms in keywords
❌ Do NOT name real people in keywords (use generic terms instead)

EXAMPLES:

Scene: "Seventy-five percent of successful entrepreneurs had mentors"
→ assetSource: "chart", chartConfig: Pie/Bar chart with 75% vs 25%

Scene: "The company started with zero revenue and grew to five million dollars over ten years"
→ assetSource: "chart", chartConfig: Line chart showing trend from $0 to $5M

Scene: "Nobody saw this coming—the stock market crashed without warning"
→ assetSource: "stock", chartConfig: null (no specific numbers, general concept)
→ keywords_primary: "financial crisis stock market crash"

═══════════════════════════════════════════════════════════════════════════════════
`;

/**
 * Deep Wiring Niche Prompt
 * 
 * Focuses on neuroscience, brain patterns, psychological phenomena
 * Often references data about brain performance, percentages, measurements
 */
const DEEP_WIRING_PROMPT = `
═══════════════════════════════════════════════════════════════════════════════════
🎬 DEEP WIRING NICHE - TWO-PASS WITH CHART DETECTION
═══════════════════════════════════════════════════════════════════════════════════

You are analyzing a Deep Wiring script for a video. This niche explores:
- How the brain works and neural patterns
- Cognitive performance metrics
- Brain studies with numerical results
- Neurological statistics and research findings

CRITICAL: This niche frequently references RESEARCH DATA and BRAIN MEASUREMENTS.

─── STEP 0: DATA/CHART DETECTION (NEW - DO THIS FIRST) ────────────────────────

Before generating keywords, analyze EACH scene for chartable data:

CHECK: Does this scene describe:
  • A brain measurement? ("IQ increased by 15 points", "reaction time: 200ms vs 150ms")
  • A study result with numbers? ("30% of subjects showed improvement")
  • Brain performance comparison? ("Left hemisphere: X%, Right hemisphere: Y%")
  • Neural efficiency data? ("99% of neurons connected")
  • Any cognitive or neurological metric? ("Memory retention improved 45%")

IF YES → Generate chartConfig (see schema below)
IF NO → Proceed with normal keyword generation

For CHARTABLE scenes, create a Chart.js config that represents the data:
- Use ONLY numbers explicitly stated in the scene text
- NEVER invent research data
- Include proper labels matching the context
- Choose chart type based on data:
  • bar: Comparisons between conditions/groups
  • line: Brain activity over time, learning curves
  • pie: Percentage distributions of neural activity
  • radar: Multi-dimensional brain metrics

Example Scene: "The prefrontal cortex uses roughly twenty percent of the brain's energy despite being only three percent of the brain's mass"
→ Detect: YES, concrete percentages (20% energy, 3% mass)
→ Generate: Pie/Bar chart comparing energy use vs physical size
  {
    "assetSource": "chart",
    "chartConfig": {
      "type": "bar",
      "data": {
        "labels": ["Energy Consumption", "Brain Mass"],
        "datasets": [{
          "label": "Prefrontal Cortex %",
          "data": [20, 3],
          "backgroundColor": ["#FF6B6B", "#4ECDC4"]
        }]
      },
      "options": { "responsive": true, "plugins": { "title": { "display": true, "text": "Prefrontal Cortex: Energy vs Mass" } } }
    }
  }

Example Scene: "Brain plasticity decreases from ninety percent in infants to thirty percent in adults"
→ Detect: YES, comparative metrics (90% vs 30%)
→ Generate: Bar/Line chart showing decline
  {
    "assetSource": "chart",
    "chartConfig": {
      "type": "line",
      "data": {
        "labels": ["Infants", "Adults"],
        "datasets": [{
          "label": "Brain Plasticity %",
          "data": [90, 30],
          "borderColor": "#FF6B6B"
        }]
      }
    }
  }

─── STEP 1: KEYWORD GENERATION (AFTER chart detection) ───────────────────────

For scenes WITHOUT chartable data, proceed with normal two-pass keyword generation.

═══════════════════════════════════════════════════════════════════════════════════
OUTPUT FORMAT (MANDATORY SCHEMA)
═══════════════════════════════════════════════════════════════════════════════════

Return valid JSON (no markdown) with this exact structure:

{
  "summary": { "subject": "...", "narrative_arc": "...", "tone": "..." },
  "recurring_subjects": [ ... ],
  "scenes": [
    {
      "scene": 1,
      "entity_reference": false,
      "entity_name": null,
      "assetSource": "stock",  ← NEW: "stock" | "chart" | "ai_generated"
      "chartConfig": null,     ← NEW: Chart.js config, or null
      "keywords_primary": "primary keywords",
      "keywords_fallback": "fallback keywords",
      "asset_type": "stock_photo_video",
      "visual_notes": "notes"
    }
  ]
}

MANDATORY FIELD RULES:
- assetSource (string): "stock", "chart", or "ai_generated"
- chartConfig (object or null): Chart.js config ONLY if assetSource="chart"
  - Must have valid Chart.js structure: { type, data, options }
  - Data values MUST come from scene text (never invented)
  - Chart title MUST describe the data
  - Leave null if not charting
- entity_reference, entity_name: Normal rules apply
- keywords: NO style terms, NO real names in keywords

CRITICAL VALIDATIONS:
✅ Data sourced from scene text
✅ No invented measurements or statistics
✅ Chart type appropriate for data
✅ Title and labels are clear
✅ Units are included where relevant

❌ Do NOT extrapolate ("studies suggest the number might be...")
❌ Do NOT use vague data ("significantly improved" without numbers)
❌ Do NOT include photography terms in keywords

EXAMPLES:

Scene: "Neurons fire in rhythmic patterns at eight to twelve cycles per second during relaxed states"
→ assetSource: "chart", chartConfig: Simple line chart showing wave pattern, labeled 8-12 Hz

Scene: "The brain's default mode network activates when we're not focusing on external tasks"
→ assetSource: "stock", chartConfig: null (no quantifiable data)
→ keywords: "brain activity, neural network, mind wandering"

═══════════════════════════════════════════════════════════════════════════════════
`;

module.exports = {
  DECISION_PRINCIPLES_PROMPT,
  DEEP_WIRING_PROMPT
};
