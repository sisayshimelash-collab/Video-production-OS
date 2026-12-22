# Chart Toggle UI Location

## JobForm Layout (Production Settings Section)

```
┌─────────────────────────────────────────────────────────────┐
│ PRODUCTION SETTINGS                                         │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│ Video Mode: [Documentary ▼]                                │
│ 📐 16:9 · Cinematic, slow-paced                           │
│                                                             │
│ TTS Provider: [Edge-TTS (Microsoft) ▼]                    │
│ ✨ Free · 100+ Voices · Word Timings                       │
│                                                             │
│ Voice Model: [Microsoft Brian (US Male) ▼]                │
│ ★ Recommended · Science / Documentary                      │
│                                                             │
│ ────────────────────────────────────────────────────────── │
│                                                             │
│ Wikimedia Commons Images              [Toggle: ON]  ⬤────  │
│ Real historical photos and entity     images               │
│                                                             │
│ ────────────────────────────────────────────────────────── │
│                                                             │
│ Allow Quote Card Fallbacks            [Toggle: OFF] ─────● │
│ Use text quotes when no images found                       │
│                                                             │
│ ────────────────────────────────────────────────────────── │
│                                                             │
│ Generate Data Charts                  [Toggle: ON]  ⬤────  │
│ Auto-generate charts for scenes with                       │
│ statistics/trends (Decision Principles,                    │
│ Deep Wiring)                                               │
│                                                             │
│ ────────────────────────────────────────────────────────── │
│                                                             │
└─────────────────────────────────────────────────────────────┘

[Generate Video]  (disabled while processing)
```

## Toggle Behavior

### Visual State
- **ON (Enabled)**: Background gray-900 (dark), dot slid right
- **OFF (Disabled)**: Background gray-300 (light), dot slid left
- **Hover**: Scale transforms for interactive feedback
- **Disabled Form State**: Opacity 50%, cursor not-allowed

### Animation
- Smooth color transition (200ms)
- Smooth dot translation
- Ring focus indicator for keyboard accessibility

## Position in Form Hierarchy

1. ✅ Script Input (Textarea)
2. ✅ Niche / Channel Selector
3. ✅ Custom AI Prompt (conditional)
4. ✅ **Production Settings**
   - Video Mode
   - TTS Provider
   - Voice Model (provider-specific)
   - **← Wikimedia Commons Images** (toggle)
   - **← Allow Quote Card Fallbacks** (toggle)
   - **← Generate Data Charts** (NEW toggle) ⭐

## Why This Location?

1. **Consistent Placement**: Follows existing toggle patterns
2. **Logical Grouping**: "Production Settings" panel groups all visual/audio configuration
3. **Discoverable**: In the main form, not hidden in advanced options
4. **Clear Purpose**: Label explains what it does, hint explains scope

## CSS Classes Applied

```jsx
button
  type="button"
  role="switch"
  aria-checked={useDataCharts}
  className={`
    relative inline-flex h-6 w-11 items-center rounded-full
    transition-colors focus:outline-none focus:ring-2 focus:ring-zinc-400 focus:ring-offset-2
    disabled:opacity-50 disabled:cursor-not-allowed
    ${useDataCharts ? 'bg-zinc-900' : 'bg-zinc-300'}
  `}
```

## Accessibility

- ✅ Semantic HTML: `<button role="switch" aria-checked={boolean}>`
- ✅ Keyboard navigable: Tab focus, Space/Enter to toggle
- ✅ Focus indicators: Ring-2 blue outline
- ✅ Disabled state: Proper styling + cursor
- ✅ Label association: `<label htmlFor="data-charts-toggle">`
- ✅ Description: Hint text below toggle

## Mobile Responsive

- Toggle size: 44px × 24px (accessible touch target)
- Label stacks above on small screens
- Full form wraps properly
- No horizontal scroll needed
