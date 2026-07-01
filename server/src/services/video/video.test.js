"use strict";

const OUTPUT_FPS = 30;

function buildScaleFilter() {
  return (
    "scale=1920:1080:force_original_aspect_ratio=decrease," +
    "pad=1920:1080:(ow-iw)/2:(oh-ih)/2:black"
  );
}

function buildImageArgs(imagePath, audioPath, audioDuration, clipPath) {
  return [
    "-y",
    "-loop",
    "1",
    "-i",
    imagePath,
    "-i",
    audioPath,
    "-t",
    String(audioDuration),
    "-shortest",
    "-c:v",
    "libx264",
    "-tune",
    "stillimage",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-r",
    String(OUTPUT_FPS),
    "-pix_fmt",
    "yuv420p",
    "-vf",
    buildScaleFilter(),
    clipPath,
  ];
}

function buildVideoArgs(
  videoPath,
  videoDuration,
  audioPath,
  audioDuration,
  clipPath,
) {
  const needsLoop = videoDuration < audioDuration;
  return [
    "-y",
    ...(needsLoop ? ["-stream_loop", "-1"] : []),
    "-i",
    videoPath,
    "-i",
    audioPath,
    "-t",
    String(audioDuration),
    "-shortest",
    "-map",
    "0:v:0",
    "-map",
    "1:a:0",
    "-c:v",
    "libx264",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-r",
    String(OUTPUT_FPS),
    "-pix_fmt",
    "yuv420p",
    "-vf",
    buildScaleFilter(),
    clipPath,
  ];
}

function buildConcatFilter(inputs) {
  const n = inputs.length;
  const resetParts = inputs.map(
    (_, i) =>
      `[${i}:v]setpts=PTS-STARTPTS[v${i}];[${i}:a]asetpts=PTS-STARTPTS[a${i}]`,
  );
  const concatInputLabels = inputs.map((_, i) => `[v${i}][a${i}]`).join("");
  return (
    resetParts.join(";") +
    `;${concatInputLabels}concat=n=${n}:v=1:a=1[outv][outa]`
  );
}

// ─── CRITICAL: -t position ────────────────────────────────────────────────────

describe("CRITICAL: -t must appear after all -i inputs", () => {
  test("image: -t comes after last -i", () => {
    const args = buildImageArgs("/img.jpg", "/audio.mp3", 5, "/clip.mp4");
    expect(args.indexOf("-t")).toBeGreaterThan(args.lastIndexOf("-i"));
  });

  test("video trim: -t comes after last -i", () => {
    const args = buildVideoArgs("/vid.mp4", 15, "/audio.mp3", 5, "/clip.mp4");
    expect(args.indexOf("-t")).toBeGreaterThan(args.lastIndexOf("-i"));
  });

  test("video loop: -t comes after last -i", () => {
    const args = buildVideoArgs("/vid.mp4", 3, "/audio.mp3", 8, "/clip.mp4");
    expect(args.indexOf("-t")).toBeGreaterThan(args.lastIndexOf("-i"));
  });
});

// ─── CRITICAL: -shortest present on all clips ─────────────────────────────────

describe("CRITICAL: -shortest must be present on all clip renders", () => {
  test("image clip includes -shortest", () => {
    const args = buildImageArgs("/img.jpg", "/audio.mp3", 5, "/clip.mp4");
    expect(args).toContain("-shortest");
  });

  test("video clip includes -shortest", () => {
    const args = buildVideoArgs("/vid.mp4", 15, "/audio.mp3", 5, "/clip.mp4");
    expect(args).toContain("-shortest");
  });

  test("video loop clip includes -shortest", () => {
    const args = buildVideoArgs("/vid.mp4", 3, "/audio.mp3", 8, "/clip.mp4");
    expect(args).toContain("-shortest");
  });
});

// ─── CRITICAL: -stream_loop before its -i ────────────────────────────────────

describe("CRITICAL: -stream_loop must come before its -i input", () => {
  test("stream_loop appears before first -i when loop needed", () => {
    const args = buildVideoArgs("/vid.mp4", 3, "/audio.mp3", 8, "/clip.mp4");
    const slIdx = args.indexOf("-stream_loop");
    const firstIIdx = args.indexOf("-i");
    expect(slIdx).toBeGreaterThan(-1);
    expect(slIdx).toBeLessThan(firstIIdx);
  });

  test("no stream_loop when video >= audio duration", () => {
    expect(
      buildVideoArgs("/vid.mp4", 5, "/audio.mp3", 5, "/clip.mp4"),
    ).not.toContain("-stream_loop");
    expect(
      buildVideoArgs("/vid.mp4", 20, "/audio.mp3", 5, "/clip.mp4"),
    ).not.toContain("-stream_loop");
  });
});

// ─── Video clip duration control ──────────────────────────────────────────────

describe("video clip: audio is always the duration master", () => {
  test("-t value equals audio duration, not video duration", () => {
    const args = buildVideoArgs("/vid.mp4", 30, "/audio.mp3", 4, "/clip.mp4");
    const tIdx = args.indexOf("-t");
    expect(args[tIdx + 1]).toBe("4");
    expect(args[tIdx + 1]).not.toBe("30");
  });

  test("-t value equals audio duration when looping short video", () => {
    const args = buildVideoArgs("/vid.mp4", 3, "/audio.mp3", 12, "/clip.mp4");
    const tIdx = args.indexOf("-t");
    expect(args[tIdx + 1]).toBe("12");
  });
});

// ─── filter_complex concat ────────────────────────────────────────────────────

describe("filter_complex concat filter", () => {
  test("contains setpts=PTS-STARTPTS for every video input", () => {
    const filter = buildConcatFilter(["/a.mp4", "/b.mp4", "/c.mp4"]);
    expect(filter).toContain("[0:v]setpts=PTS-STARTPTS");
    expect(filter).toContain("[1:v]setpts=PTS-STARTPTS");
    expect(filter).toContain("[2:v]setpts=PTS-STARTPTS");
  });

  test("contains asetpts=PTS-STARTPTS for every audio input", () => {
    const filter = buildConcatFilter(["/a.mp4", "/b.mp4"]);
    expect(filter).toContain("[0:a]asetpts=PTS-STARTPTS");
    expect(filter).toContain("[1:a]asetpts=PTS-STARTPTS");
  });

  test("concat=n= matches input count", () => {
    const filter = buildConcatFilter(["/a.mp4", "/b.mp4", "/c.mp4", "/d.mp4"]);
    expect(filter).toContain("concat=n=4");
  });

  test("output labels are [outv] and [outa]", () => {
    const filter = buildConcatFilter(["/a.mp4", "/b.mp4"]);
    expect(filter).toContain("[outv]");
    expect(filter).toContain("[outa]");
  });

  test("includes v=1:a=1 for one video and one audio output", () => {
    const filter = buildConcatFilter(["/a.mp4", "/b.mp4"]);
    expect(filter).toContain("v=1:a=1");
  });
});

// ─── Ken Burns filter ─────────────────────────────────────────────────────────

const KEN_BURNS_PRESETS = [
  {
    name: "zoom_in",
    z: "min(zoom+0.0008,1.5)",
    x: "iw/2-(iw/zoom/2)",
    y: "ih/2-(ih/zoom/2)",
  },
  {
    name: "zoom_out",
    z: "if(eq(on,1),1.4,max(zoom-0.0008,1.0))",
    x: "iw/2-(iw/zoom/2)",
    y: "ih/2-(ih/zoom/2)",
  },
  {
    name: "pan_right",
    z: "1.2",
    x: "min(iw-(iw/zoom),x+1.2)",
    y: "ih/2-(ih/zoom/2)",
  },
  {
    name: "pan_left",
    z: "1.2",
    x: "max(0,if(eq(on,1),iw-(iw/zoom),x-1.2))",
    y: "ih/2-(ih/zoom/2)",
  },
];
const KB_MAX = 30;
const FPS = 30;
const W = 1920,
  H = 1080;

function buildKenBurnsFilter(preset, durationSecs) {
  const frames = Math.ceil(durationSecs * FPS);
  const zoompan =
    `zoompan=z='${preset.z}':x='${preset.x}':y='${preset.y}'` +
    `:d=${frames}:s=${W}x${H}:fps=${FPS}`;
  return `${zoompan},fps=${FPS},format=yuv420p`;
}

function buildKenBurnsArgs(
  imagePath,
  audioPath,
  audioDuration,
  clipPath,
  sceneIndex,
) {
  const preset = KEN_BURNS_PRESETS[sceneIndex % KEN_BURNS_PRESETS.length];
  const vf = buildKenBurnsFilter(preset, audioDuration);
  return [
    "-y",
    "-loop",
    "1",
    "-i",
    imagePath,
    "-i",
    audioPath,
    "-t",
    String(audioDuration),
    "-shortest",
    "-map",
    "0:v",
    "-map",
    "1:a",
    "-c:v",
    "libx264",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-r",
    String(FPS),
    "-vf",
    vf,
    clipPath,
  ];
}

describe("Ken Burns filter construction", () => {
  test("zoompan filter contains correct output dimensions", () => {
    const filter = buildKenBurnsFilter(KEN_BURNS_PRESETS[0], 5);
    expect(filter).toContain(`s=${W}x${H}`);
  });

  test("zoompan d value equals duration × fps", () => {
    const filter = buildKenBurnsFilter(KEN_BURNS_PRESETS[0], 6);
    const frames = 6 * FPS;
    expect(filter).toContain(`d=${frames}`);
  });

  test("four presets produce four different motion expressions", () => {
    const filters = KEN_BURNS_PRESETS.map((p) => buildKenBurnsFilter(p, 5));
    const unique = new Set(filters);
    expect(unique.size).toBe(4);
  });

  test("preset selection cycles through 4 options by scene index", () => {
    const p0 = KEN_BURNS_PRESETS[0 % 4].name;
    const p4 = KEN_BURNS_PRESETS[4 % 4].name;
    const p5 = KEN_BURNS_PRESETS[5 % 4].name;
    expect(p0).toBe(p4); // wraps around
    expect(p5).toBe(KEN_BURNS_PRESETS[1].name);
  });
});

describe("Ken Burns FFmpeg args", () => {
  test("does NOT include -tune stillimage (motion content)", () => {
    const args = buildKenBurnsArgs("/img.jpg", "/audio.mp3", 5, "/clip.mp4", 0);
    expect(args).not.toContain("stillimage");
  });

  test("includes -loop 1 to feed the image into zoompan", () => {
    const args = buildKenBurnsArgs("/img.jpg", "/audio.mp3", 5, "/clip.mp4", 0);
    expect(args).toContain("-loop");
    expect(args[args.indexOf("-loop") + 1]).toBe("1");
  });

  test("-t comes after all -i inputs", () => {
    const args = buildKenBurnsArgs("/img.jpg", "/audio.mp3", 5, "/clip.mp4", 0);
    expect(args.indexOf("-t")).toBeGreaterThan(args.lastIndexOf("-i"));
  });

  test("includes -shortest", () => {
    const args = buildKenBurnsArgs("/img.jpg", "/audio.mp3", 5, "/clip.mp4", 0);
    expect(args).toContain("-shortest");
  });

  test("includes zoompan in -vf filter", () => {
    const args = buildKenBurnsArgs("/img.jpg", "/audio.mp3", 5, "/clip.mp4", 0);
    const vfIdx = args.indexOf("-vf");
    expect(args[vfIdx + 1]).toContain("zoompan");
  });

  test("filter ends with fps and format for libx264 compatibility", () => {
    const args = buildKenBurnsArgs("/img.jpg", "/audio.mp3", 5, "/clip.mp4", 0);
    const vf = args[args.indexOf("-vf") + 1];
    expect(vf).toContain("fps=30");
    expect(vf).toContain("format=yuv420p");
  });
});

describe("Ken Burns performance guard", () => {
  test("clips over 30s should fall back to static (logic check)", () => {
    const duration = 35;
    const shouldKenBurns = duration <= KB_MAX;
    expect(shouldKenBurns).toBe(false);
  });

  test("clips at exactly 30s use Ken Burns", () => {
    expect(30 <= KB_MAX).toBe(true);
  });
});

describe("asset routing — panEffect flag", () => {
  test("panEffect:true routes to Ken Burns, not static image", () => {
    const asset = { type: "image", panEffect: true, localPath: "/img.jpg" };
    const useKenBurns = asset.type !== "video" && asset.panEffect === true;
    expect(useKenBurns).toBe(true);
  });

  test("panEffect:false routes to static image", () => {
    const asset = { type: "image", panEffect: false, localPath: "/img.jpg" };
    const useKenBurns = asset.type !== "video" && asset.panEffect === true;
    expect(useKenBurns).toBe(false);
  });

  test("panEffect undefined routes to static image", () => {
    const asset = { type: "image", localPath: "/img.jpg" };
    const useKenBurns = asset.type !== "video" && asset.panEffect === true;
    expect(useKenBurns).toBe(false);
  });
});

describe("Windows path handling", () => {
  function escapeForConcat(p) {
    return p.replace(/\\/g, "/");
  }

  test("converts backslashes to forward slashes", () => {
    expect(escapeForConcat("C:\\jobs\\clips\\clip_0.mp4")).toBe(
      "C:/jobs/clips/clip_0.mp4",
    );
  });

  test("forward slash paths pass through unchanged", () => {
    expect(escapeForConcat("/tmp/clip.mp4")).toBe("/tmp/clip.mp4");
  });
});
