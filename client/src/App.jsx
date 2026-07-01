import { useJob } from "./features/job/useJob";
import { JobForm } from "./features/job/JobForm";
import { JobStatus } from "./features/job/JobStatus";
import { VideoPreview } from "./features/preview/VideoPreview";
import { SceneManifest } from "./features/visualizer/SceneManifest";

const ACTIVE_STATES = [
  "CREATED",
  "PARSING",
  "FETCHING_ASSETS",
  "GENERATING_VOICE",
  "RENDERING",
];

export default function App() {
  const { job, loading, error, startJob, reset } = useJob();

  const isProcessing = loading || (job && ACTIVE_STATES.includes(job.status));
  const isActive = job && ACTIVE_STATES.includes(job.status);
  const showReset =
    job && (job.status === "COMPLETE" || job.status === "FAILED");
  const showScenes = job && job.scenes?.length > 0;

  return (
    <div className="min-h-screen bg-zinc-50">
      <div className="max-w-3xl mx-auto px-4 py-10 space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div className="space-y-0.5">
            <h1 className="text-base font-semibold text-zinc-900 tracking-tight">
              Video Production OS
            </h1>
            <p className="text-xs text-zinc-400">
              Football Narrative Reconstruction Engine
            </p>
          </div>
          {showReset && (
            <button
              onClick={reset}
              className="text-xs text-zinc-400 hover:text-zinc-600 transition-colors mt-0.5"
            >
              ← New job
            </button>
          )}
        </div>

        {/* Script input */}
        {!job && (
          <section className="space-y-2">
            {/* JobForm calls onSubmit({ script, voiceModel }) */}
            <JobForm onSubmit={startJob} disabled={isProcessing} />
            {error && !job && <p className="text-xs text-red-600">{error}</p>}
          </section>
        )}

        {/* Job status card */}
        {job && (
          <section className="bg-white border border-zinc-100 rounded-xl p-5">
            <JobStatus job={job} error={error} />
          </section>
        )}

        {/* Video preview */}
        {job?.status === "COMPLETE" && (
          <section>
            <VideoPreview job={job} />
          </section>
        )}

        {/* Visual contract inspector — shows during and after processing */}
        {showScenes && (
          <section>
            <SceneManifest scenes={job.scenes} isActive={isActive} />
          </section>
        )}
      </div>
    </div>
  );
}
