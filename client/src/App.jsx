import { useState } from "react";
import { useJob } from "./features/job/useJob";
import { JobForm } from "./features/job/JobForm";
import { JobStatus } from "./features/job/JobStatus";
import { VideoPreview } from "./features/preview/VideoPreview";
import { SceneManifest } from "./features/visualizer/SceneManifest";
import { VideoLibrary } from "./features/library/VideoLibrary";
import { AssetBrowser } from "./features/assets/AssetBrowser";
import { NicheManagement } from "./features/niches/NicheManagement";
import { Settings } from "./features/settings/Settings";
import { ContentLibrary } from "./features/content/ContentLibrary";

const ACTIVE_STATES = [
  "CREATED",
  "PARSING",
  "KEYWORD_REVIEW",
  "FETCHING_ASSETS",
  "GENERATING_VOICE",
  "RENDERING",
];

export default function App() {
  const { job, loading, error, startJob, reset, refreshJob } = useJob();
  const [activeTab, setActiveTab] = useState("create");

  const isProcessing = loading || (job && ACTIVE_STATES.includes(job.status));
  const isActive = job && ACTIVE_STATES.includes(job.status);
  const showReset =
    job && (job.status === "COMPLETE" || job.status === "FAILED");
  const showScenes = job && job.scenes?.length > 0;

  // Auto-switch to create tab if job is active
  if (isActive && activeTab !== "create") {
    setActiveTab("create");
  }

  return (
    <div className="min-h-screen bg-zinc-50">
      <div className="max-w-5xl mx-auto px-4 py-10 space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div className="space-y-0.5">
            <h1 className="text-base font-semibold text-zinc-900 tracking-tight">
              Video Production OS
            </h1>
            <p className="text-xs text-zinc-400">
              AI-Powered Video Generation Platform
            </p>
          </div>
          {showReset && activeTab === "create" && (
            <button
              onClick={reset}
              className="text-xs text-zinc-400 hover:text-zinc-600 transition-colors mt-0.5"
            >
              ← New job
            </button>
          )}
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 border-b border-zinc-200">
          <button
            onClick={() => setActiveTab("create")}
            disabled={isActive}
            className={`px-4 py-2 text-sm font-medium transition-colors relative ${
              activeTab === "create"
                ? "text-zinc-900"
                : "text-zinc-400 hover:text-zinc-600"
            } ${isActive ? "cursor-not-allowed opacity-50" : ""}`}
          >
            Create
            {activeTab === "create" && (
              <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-zinc-900" />
            )}
          </button>
          <button
            onClick={() => setActiveTab("ideas")}
            disabled={isActive}
            className={`px-4 py-2 text-sm font-medium transition-colors relative ${
              activeTab === "ideas"
                ? "text-zinc-900"
                : "text-zinc-400 hover:text-zinc-600"
            } ${isActive ? "cursor-not-allowed opacity-50" : ""}`}
          >
            Ideas
            {activeTab === "ideas" && (
              <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-zinc-900" />
            )}
          </button>
          <button
            onClick={() => setActiveTab("library")}
            disabled={isActive}
            className={`px-4 py-2 text-sm font-medium transition-colors relative ${
              activeTab === "library"
                ? "text-zinc-900"
                : "text-zinc-400 hover:text-zinc-600"
            } ${isActive ? "cursor-not-allowed opacity-50" : ""}`}
          >
            Library
            {activeTab === "library" && (
              <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-zinc-900" />
            )}
          </button>
          <button
            onClick={() => setActiveTab("assets")}
            disabled={isActive}
            className={`px-4 py-2 text-sm font-medium transition-colors relative ${
              activeTab === "assets"
                ? "text-zinc-900"
                : "text-zinc-400 hover:text-zinc-600"
            } ${isActive ? "cursor-not-allowed opacity-50" : ""}`}
          >
            Assets
            {activeTab === "assets" && (
              <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-zinc-900" />
            )}
          </button>
          <button
            onClick={() => setActiveTab("niches")}
            disabled={isActive}
            className={`px-4 py-2 text-sm font-medium transition-colors relative ${
              activeTab === "niches"
                ? "text-zinc-900"
                : "text-zinc-400 hover:text-zinc-600"
            } ${isActive ? "cursor-not-allowed opacity-50" : ""}`}
          >
            Niches
            {activeTab === "niches" && (
              <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-zinc-900" />
            )}
          </button>
          <button
            onClick={() => setActiveTab("settings")}
            disabled={isActive}
            className={`px-4 py-2 text-sm font-medium transition-colors relative ${
              activeTab === "settings"
                ? "text-zinc-900"
                : "text-zinc-400 hover:text-zinc-600"
            } ${isActive ? "cursor-not-allowed opacity-50" : ""}`}
          >
            Settings
            {activeTab === "settings" && (
              <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-zinc-900" />
            )}
          </button>
        </div>

        {/* Tab Content */}
        {activeTab === "create" && (
          <>
            {/* Script input */}
            {!job && (
              <section className="space-y-2">
                <JobForm onSubmit={startJob} disabled={isProcessing} />
                {error && !job && <p className="text-xs text-red-600">{error}</p>}
              </section>
            )}

            {/* Job status card */}
            {job && (
              <section className="bg-white border border-zinc-100 rounded-xl p-5">
                <JobStatus job={job} error={error} onJobUpdate={refreshJob} />
              </section>
            )}

            {/* Video preview */}
            {job?.status === "COMPLETE" && (
              <section>
                <VideoPreview job={job} />
              </section>
            )}

            {/* Visual contract inspector */}
            {showScenes && (
              <section>
                <SceneManifest scenes={job.scenes} isActive={isActive} />
              </section>
            )}
          </>
        )}

        {activeTab === "ideas" && (
          <section>
            <ContentLibrary />
          </section>
        )}

        {activeTab === "library" && (
          <section>
            <VideoLibrary />
          </section>
        )}

        {activeTab === "assets" && (
          <section>
            <AssetBrowser />
          </section>
        )}

        {activeTab === "niches" && (
          <section>
            <NicheManagement />
          </section>
        )}

        {activeTab === "settings" && (
          <section>
            <Settings />
          </section>
        )}
      </div>
    </div>
  );
}
