import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useJob } from "../features/job/useJob";
import { JobForm } from "../features/job/JobForm";
import { JobStatus } from "../features/job/JobStatus";
import { VideoPreview } from "../features/preview/VideoPreview";
import { Film, Plus, LogOut, Sparkles, Layers, Clapperboard, Lightbulb, Library, Image as ImageIcon, Target, Settings as SettingsIcon } from "lucide-react";
import { SceneEditor } from "../features/scenes/SceneEditor";
import { SceneManifest } from "../features/visualizer/SceneManifest";
import { VideoLibrary } from "../features/library/VideoLibrary";
import { AssetBrowser } from "../features/assets/AssetBrowser";
import { NicheManagement } from "../features/niches/NicheManagement";
import { Settings } from "../features/settings/Settings";
import { ContentLibrary } from "../features/content/ContentLibrary";
import CustomVideoBuilder from "../features/custom-video/CustomVideoBuilder";
import { BatchQueue } from "../features/batch/BatchQueue";

const ACTIVE_STATES = [
  "CREATED",
  "PARSING",
  "KEYWORD_REVIEW",
  "FETCHING_ASSETS",
  "GENERATING_VOICE",
  "RENDERING",
];

const TABS = [
  { id: "create", label: "Create", icon: Sparkles },
  { id: "batch", label: "Batch", icon: Layers },
  { id: "custom", label: "Custom", icon: Clapperboard },
  { id: "ideas", label: "Ideas", icon: Lightbulb },
  { id: "library", label: "Library", icon: Library },
  { id: "assets", label: "Assets", icon: ImageIcon },
  { id: "niches", label: "Niches", icon: Target },
  { id: "settings", label: "Settings", icon: SettingsIcon },
];

export default function Dashboard() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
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

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const activeIndex = Math.max(0, TABS.findIndex((t) => t.id === activeTab));

  return (
    <div className="min-h-screen relative">
      <div className="vp-backdrop" aria-hidden="true">
        <div className="vp-orb vp-orb-1" />
        <div className="vp-orb vp-orb-2" />
        <div className="vp-orb vp-orb-3" />
      </div>

      <div className="relative z-10 max-w-7xl mx-auto px-3 sm:px-4 md:px-6 lg:px-8 py-4 sm:py-8 lg:py-10">
        <header className="mb-6 sm:mb-8 vp-rise">
          <div className="flex items-center justify-between gap-3">
            <button onClick={() => navigate('/')} className="group flex items-center gap-3 text-left" aria-label="Visay home">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 via-fuchsia-500 to-cyan-400 shadow-lg shadow-violet-500/30 transition-transform duration-300 group-hover:scale-105 group-hover:rotate-3">
                <Film size={22} className="text-white" />
              </span>
              <span>
                <span className="block text-xl font-bold tracking-tight gradient-text">Visay</span>
                <span className="block text-xs font-medium text-zinc-500">Script in, finished video out</span>
              </span>
            </button>

            <div className="flex items-center gap-2 sm:gap-3">
              {showReset && activeTab === "create" && (
                <button onClick={reset} className="vp-btn vp-btn-ghost vp-btn-sm">
                  <Plus size={14} /> <span className="hidden sm:inline">New project</span><span className="sm:hidden">New</span>
                </button>
              )}
              <div className="glass flex items-center gap-2 rounded-xl border border-white/10 px-3 py-1.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-500 text-xs font-bold text-white">
                  {user?.username?.[0]?.toUpperCase() || 'U'}
                </span>
                <span className="hidden sm:block leading-tight">
                  <span className="block text-xs font-semibold text-zinc-900">{user?.username}</span>
                  <span className="block text-[10px] capitalize text-zinc-500">{user?.tier} tier</span>
                </span>
              </div>
              <button onClick={handleLogout} className="vp-btn vp-btn-ghost vp-btn-sm" aria-label="Log out">
                <LogOut size={14} /> <span className="hidden sm:inline">Log out</span>
              </button>
            </div>
          </div>
        </header>

        <nav className="mb-6 sm:mb-8 vp-rise" style={{ '--d': '80ms' }} aria-label="Sections">
          <div className="glass relative rounded-2xl border border-white/10 p-1.5">
            <div className="relative flex gap-1 overflow-x-auto hide-scrollbar">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 shadow-lg shadow-violet-600/30 transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
                style={{ width: `${100 / TABS.length}%`, transform: `translateX(${activeIndex * 100}%)` }}
              />
              {TABS.map((tab) => {
                const Icon = tab.icon;
                const selected = activeTab === tab.id;
                const locked = isActive && tab.id !== "create";
                return (
                  <button
                    key={tab.id}
                    onClick={() => !locked && setActiveTab(tab.id)}
                    disabled={locked}
                    aria-current={selected ? 'page' : undefined}
                    className={`relative z-10 flex flex-1 min-w-[3rem] items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors duration-300 ${
                      selected ? 'text-white' : 'text-zinc-500 hover:text-zinc-900'
                    } ${locked ? 'opacity-40 cursor-not-allowed' : ''}`}
                  >
                    <Icon size={16} />
                    <span className="hidden md:inline">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </nav>

        {/* Tab Content */}
        <main key={activeTab} className="vp-tab-panel">
          {activeTab === "create" && (
            <div className="space-y-4 sm:space-y-6">
              {/* Script input */}
              {!job && (
                <div className="glass border border-white/50 rounded-xl sm:rounded-2xl p-4 sm:p-6 md:p-8 shadow-xl">
                  <JobForm onSubmit={startJob} disabled={isProcessing} />
                  {error && !job && (
                    <div className="mt-4 p-3 sm:p-4 bg-red-50 border border-red-200 rounded-xl">
                      <p className="text-xs sm:text-sm text-red-600 font-medium">{error}</p>
                    </div>
                  )}
                </div>
              )}

              {/* Job status card */}
              {job && (
                <div className="glass border border-white/50 rounded-xl sm:rounded-2xl p-4 sm:p-6 md:p-8 shadow-xl">
                  <JobStatus job={job} error={error} onJobUpdate={refreshJob} />
                </div>
              )}

              {/* Video preview */}
              {job?.status === "COMPLETE" && (
                <div className="glass border border-white/50 rounded-xl sm:rounded-2xl p-4 sm:p-6 md:p-8 shadow-xl">
                  <VideoPreview job={job} />
                </div>
              )}

              {/* Swap any scene's visual after the video is done */}
              {job?.status === "COMPLETE" && showScenes && (
                <div className="glass border border-white/50 rounded-xl sm:rounded-2xl p-4 sm:p-6 md:p-8 shadow-xl">
                  <SceneEditor job={job} onRefresh={refreshJob} />
                </div>
              )}

              {/* Visual contract inspector */}
              {showScenes && job?.status !== "COMPLETE" && (
                <div className="glass border border-white/50 rounded-xl sm:rounded-2xl p-4 sm:p-6 md:p-8 shadow-xl">
                  <SceneManifest scenes={job.scenes} isActive={isActive} />
                </div>
              )}
            </div>
          )}

          {activeTab === "ideas" && (
            <div className="glass border border-white/50 rounded-xl sm:rounded-2xl p-4 sm:p-6 md:p-8 shadow-xl">
              <ContentLibrary />
            </div>
          )}

          {activeTab === "batch" && (
            <div className="glass border border-white/50 rounded-xl sm:rounded-2xl p-4 sm:p-6 md:p-8 shadow-xl">
              <BatchQueue />
            </div>
          )}

          {activeTab === "custom" && (
            <div className="glass border border-white/50 rounded-xl sm:rounded-2xl p-4 sm:p-6 md:p-8 shadow-xl">
              <CustomVideoBuilder />
            </div>
          )}

          {activeTab === "library" && (
            <div className="glass border border-white/50 rounded-xl sm:rounded-2xl p-4 sm:p-6 md:p-8 shadow-xl">
              <VideoLibrary />
            </div>
          )}

          {activeTab === "assets" && (
            <div className="glass border border-white/50 rounded-xl sm:rounded-2xl p-4 sm:p-6 md:p-8 shadow-xl">
              <AssetBrowser />
            </div>
          )}

          {activeTab === "niches" && (
            <div className="glass border border-white/50 rounded-xl sm:rounded-2xl p-4 sm:p-6 md:p-8 shadow-xl">
              <NicheManagement />
            </div>
          )}

          {activeTab === "settings" && (
            <div className="glass border border-white/50 rounded-xl sm:rounded-2xl p-4 sm:p-6 md:p-8 shadow-xl">
              <Settings />
            </div>
          )}
        </main>

        {/* Footer */}
        <footer className="mt-8 sm:mt-12 lg:mt-16 text-center fade-in safe-padding-bottom" style={{ animationDelay: '0.3s' }}>
          <p className="text-[10px] sm:text-xs text-slate-400 font-medium">
            Powered by AI • Built with precision • Designed for creators
          </p>
        </footer>
      </div>
    </div>
  );
}
