import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useJob } from "../features/job/useJob";
import { JobForm } from "../features/job/JobForm";
import { JobStatus } from "../features/job/JobStatus";
import { VideoPreview } from "../features/preview/VideoPreview";
import { SceneManifest } from "../features/visualizer/SceneManifest";
import { VideoLibrary } from "../features/library/VideoLibrary";
import { AssetBrowser } from "../features/assets/AssetBrowser";
import { NicheManagement } from "../features/niches/NicheManagement";
import { Settings } from "../features/settings/Settings";
import { ContentLibrary } from "../features/content/ContentLibrary";

const ACTIVE_STATES = [
  "CREATED",
  "PARSING",
  "KEYWORD_REVIEW",
  "FETCHING_ASSETS",
  "GENERATING_VOICE",
  "RENDERING",
];

const TABS = [
  { id: "create", label: "Create", icon: "✨" },
  { id: "ideas", label: "Ideas", icon: "💡" },
  { id: "library", label: "Library", icon: "📚" },
  { id: "assets", label: "Assets", icon: "🎨" },
  { id: "niches", label: "Niches", icon: "🎯" },
  { id: "settings", label: "Settings", icon: "⚙️" },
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

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/30 to-indigo-50/50">
      {/* Animated background gradient - reduced on mobile for performance */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-1/2 -right-1/2 w-[800px] sm:w-[1000px] h-[800px] sm:h-[1000px] rounded-full bg-gradient-to-br from-indigo-200/20 via-purple-200/20 to-pink-200/20 blur-3xl animate-pulse" />
        <div className="absolute -bottom-1/2 -left-1/2 w-[800px] sm:w-[1000px] h-[800px] sm:h-[1000px] rounded-full bg-gradient-to-tr from-blue-200/20 via-cyan-200/20 to-teal-200/20 blur-3xl animate-pulse" style={{ animationDelay: '1s' }} />
      </div>

      <div className="relative max-w-7xl mx-auto px-3 sm:px-4 md:px-6 lg:px-8 py-4 sm:py-8 lg:py-12 safe-padding">
        {/* Premium Header */}
        <header className="mb-6 sm:mb-8 lg:mb-12 fade-in">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4">
            <div className="space-y-1 sm:space-y-2">
              <div className="flex items-center gap-2 sm:gap-3">
                <button
                  onClick={() => navigate('/')}
                  className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 flex items-center justify-center shadow-lg shadow-indigo-500/50 shine hover:scale-110 transition-transform cursor-pointer"
                >
                  <svg className="w-6 h-6 sm:w-7 sm:h-7 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                  </svg>
                </button>
                <div>
                  <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-slate-900 tracking-tight">
                    <span className="gradient-text">Visay</span>
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-500 font-medium">
                    AI-Powered Video Generation
                  </p>
                </div>
              </div>
            </div>
            
            <div className="flex items-center gap-2 sm:gap-3">
              {/* User info */}
              <div className="glass border border-white/50 rounded-xl px-3 sm:px-4 py-2 shadow-lg">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-gradient-to-br from-indigo-500 to-purple-500 flex items-center justify-center">
                    <span className="text-white text-xs sm:text-sm font-bold">
                      {user?.username?.[0]?.toUpperCase() || 'U'}
                    </span>
                  </div>
                  <div className="hidden sm:block">
                    <p className="text-xs font-semibold text-slate-900">{user?.username}</p>
                    <p className="text-[10px] text-slate-500 capitalize">{user?.tier} tier</p>
                  </div>
                </div>
              </div>

              {/* Logout button */}
              <button
                onClick={handleLogout}
                className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium text-slate-600 hover:text-red-600 bg-white/80 backdrop-blur-sm hover:bg-red-50 border border-slate-200/50 hover:border-red-300 rounded-xl transition-all duration-200 hover:shadow-lg hover:scale-105 mobile-tap-highlight"
              >
                <svg className="w-3 h-3 sm:w-4 sm:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
                <span className="hidden sm:inline">Logout</span>
              </button>

              {showReset && activeTab === "create" && (
                <button
                  onClick={reset}
                  className="group flex items-center gap-2 px-3 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-medium text-slate-600 hover:text-slate-900 bg-white/80 backdrop-blur-sm hover:bg-white border border-slate-200/50 rounded-xl transition-all duration-200 hover:shadow-lg hover:scale-105 mobile-tap-highlight"
                >
                  <svg className="w-3 h-3 sm:w-4 sm:h-4 transition-transform group-hover:-translate-x-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                  </svg>
                  <span className="hidden sm:inline">New Project</span>
                  <span className="sm:hidden">New</span>
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Premium Tab Navigation */}
        <nav className="mb-4 sm:mb-6 lg:mb-8 fade-in" style={{ animationDelay: '0.1s' }}>
          <div className="glass border border-white/50 rounded-2xl p-1.5 sm:p-2 shadow-xl">
            <div className="flex items-center gap-1 sm:gap-2 overflow-x-auto scrollbar-thin hide-scrollbar smooth-scroll snap-x snap-mandatory">
              {TABS.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => !isActive && setActiveTab(tab.id)}
                  disabled={isActive && tab.id !== "create"}
                  className={`
                    group relative flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 md:px-6 py-2 sm:py-3 text-xs sm:text-sm font-medium rounded-xl transition-all duration-200 whitespace-nowrap snap-start mobile-tap-highlight flex-shrink-0
                    ${activeTab === tab.id
                      ? "bg-gradient-to-r from-indigo-500 to-purple-500 text-white shadow-lg shadow-indigo-500/50"
                      : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
                    }
                    ${isActive && tab.id !== "create" ? "opacity-40 cursor-not-allowed" : "hover:scale-105"}
                  `}
                >
                  <span className="text-base sm:text-lg">{tab.icon}</span>
                  <span className="hidden sm:inline">{tab.label}</span>
                  {activeTab === tab.id && (
                    <span className="absolute inset-0 rounded-xl bg-white/20 animate-pulse" />
                  )}
                </button>
              ))}
            </div>
          </div>
        </nav>

        {/* Tab Content */}
        <main className="fade-in" style={{ animationDelay: '0.2s' }}>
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

              {/* Visual contract inspector */}
              {showScenes && (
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
