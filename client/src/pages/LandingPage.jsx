import { Link } from 'react-router-dom';

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/30 to-indigo-50/50 overflow-hidden">
      {/* Animated background */}
      <div className="fixed inset-0 pointer-events-none">
        <div className="absolute -top-1/2 -right-1/2 w-[1000px] h-[1000px] rounded-full bg-gradient-to-br from-indigo-200/20 via-purple-200/20 to-pink-200/20 blur-3xl animate-pulse" />
        <div className="absolute -bottom-1/2 -left-1/2 w-[1000px] h-[1000px] rounded-full bg-gradient-to-tr from-blue-200/20 via-cyan-200/20 to-teal-200/20 blur-3xl animate-pulse" style={{ animationDelay: '1s' }} />
      </div>

      {/* Navigation */}
      <nav className="relative z-10 glass border-b border-white/50 safe-padding">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 flex items-center justify-center shadow-lg shadow-indigo-500/50 shine">
                <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
              </div>
              <span className="text-xl font-bold text-slate-900">
                <span className="gradient-text">Visay</span>
              </span>
            </div>
            <Link
              to="/login"
              className="px-6 py-2.5 bg-gradient-to-r from-indigo-500 to-purple-500 text-white text-sm font-semibold rounded-xl hover:shadow-lg hover:shadow-indigo-500/50 transition-all duration-200 hover:scale-105"
            >
              Launch App
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 sm:pt-24 pb-12 sm:pb-16">
        <div className="text-center space-y-8 fade-in">
          {/* Badge */}
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-gradient-to-r from-indigo-50 to-purple-50 border border-indigo-200/50 text-sm font-medium text-indigo-700">
            <span className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse" />
            AI-Powered Video Generation Platform
          </div>

          {/* Main Heading */}
          <h1 className="text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-bold text-slate-900 tracking-tight leading-tight">
            Transform Scripts into
            <br />
            <span className="gradient-text">Professional Videos</span>
          </h1>

          {/* Subheading */}
          <p className="max-w-2xl mx-auto text-lg sm:text-xl text-slate-600 leading-relaxed">
            Automate your video production with AI-powered narration, intelligent asset selection, and seamless rendering. Create documentary-quality videos in minutes, not hours.
          </p>

          {/* CTA Buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
            <Link
              to="/register"
              className="group px-8 py-4 bg-gradient-to-r from-indigo-500 to-purple-500 text-white text-lg font-semibold rounded-xl shadow-lg shadow-indigo-500/50 hover:shadow-xl hover:shadow-indigo-500/60 transition-all duration-200 hover:scale-105 flex items-center gap-2"
            >
              Try It Now - Free
              <svg className="w-5 h-5 group-hover:translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
              </svg>
            </Link>
            <a
              href="#how-it-works"
              className="px-8 py-4 bg-white/80 backdrop-blur-sm border border-slate-200/50 text-slate-700 text-lg font-semibold rounded-xl hover:bg-white hover:shadow-lg transition-all duration-200 hover:scale-105"
            >
              See How It Works
            </a>
          </div>

          {/* Trust Indicators */}
          <div className="flex flex-wrap items-center justify-center gap-6 pt-8 text-sm text-slate-500">
            <div className="flex items-center gap-2">
              <svg className="w-5 h-5 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              No Credit Card Required
            </div>
            <div className="flex items-center gap-2">
              <svg className="w-5 h-5 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              Free AI Generation
            </div>
            <div className="flex items-center gap-2">
              <svg className="w-5 h-5 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              Full HD 1080p Output
            </div>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24">
        <div className="text-center mb-16 fade-in">
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-bold text-slate-900 mb-4">
            Everything You Need to Create
          </h2>
          <p className="text-lg text-slate-600">
            Powerful features that make video production effortless
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
          {/* Feature 1 */}
          <div className="glass border border-white/50 rounded-2xl p-6 sm:p-8 hover:shadow-xl transition-all duration-300 hover:scale-105 fade-in group">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-500 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
              </svg>
            </div>
            <h3 className="text-xl font-bold text-slate-900 mb-3">AI-Powered Intelligence</h3>
            <p className="text-slate-600 leading-relaxed">
              Gemini AI analyzes your script to generate intelligent keywords, detect entities, and understand narrative context for perfect asset selection.
            </p>
          </div>

          {/* Feature 2 */}
          <div className="glass border border-white/50 rounded-2xl p-6 sm:p-8 hover:shadow-xl transition-all duration-300 hover:scale-105 fade-in group" style={{ animationDelay: '0.1s' }}>
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
              </svg>
            </div>
            <h3 className="text-xl font-bold text-slate-900 mb-3">Premium Voice Synthesis</h3>
            <p className="text-slate-600 leading-relaxed">
              Choose from 100+ Edge TTS neural voices or premium Fish Audio models for natural-sounding narration with perfect timing.
            </p>
          </div>

          {/* Feature 3 */}
          <div className="glass border border-white/50 rounded-2xl p-6 sm:p-8 hover:shadow-xl transition-all duration-300 hover:scale-105 fade-in group" style={{ animationDelay: '0.2s' }}>
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-500 to-cyan-500 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            </div>
            <h3 className="text-xl font-bold text-slate-900 mb-3">AI Image Generation</h3>
            <p className="text-slate-600 leading-relaxed">
              Generate custom visuals with Cloudflare Workers AI (Stable Diffusion XL, Flux) with character consistency and environmental scenes.
            </p>
          </div>

          {/* Feature 4 */}
          <div className="glass border border-white/50 rounded-2xl p-6 sm:p-8 hover:shadow-xl transition-all duration-300 hover:scale-105 fade-in group" style={{ animationDelay: '0.3s' }}>
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <h3 className="text-xl font-bold text-slate-900 mb-3">Wikimedia Commons</h3>
            <p className="text-slate-600 leading-relaxed">
              Automatically fetch real historical photos and entity images from Wikimedia Commons with proper attribution for authentic content.
            </p>
          </div>

          {/* Feature 5 */}
          <div className="glass border border-white/50 rounded-2xl p-6 sm:p-8 hover:shadow-xl transition-all duration-300 hover:scale-105 fade-in group" style={{ animationDelay: '0.4s' }}>
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-orange-500 to-red-500 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
            </div>
            <h3 className="text-xl font-bold text-slate-900 mb-3">Professional Rendering</h3>
            <p className="text-slate-600 leading-relaxed">
              FFmpeg-powered video rendering at 1920x1080 @ 30fps with audio-first architecture for perfect synchronization.
            </p>
          </div>

          {/* Feature 6 */}
          <div className="glass border border-white/50 rounded-2xl p-6 sm:p-8 hover:shadow-xl transition-all duration-300 hover:scale-105 fade-in group" style={{ animationDelay: '0.5s' }}>
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-violet-500 to-purple-500 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </div>
            <h3 className="text-xl font-bold text-slate-900 mb-3">Niche Management</h3>
            <p className="text-slate-600 leading-relaxed">
              Create reusable channel configurations with custom AI prompts, voice settings, and visual preferences for consistent branding.
            </p>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24">
        <div className="text-center mb-16 fade-in">
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-bold text-slate-900 mb-4">
            How It Works
          </h2>
          <p className="text-lg text-slate-600">
            From script to video in 4 simple steps
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
          {/* Step 1 */}
          <div className="relative fade-in group">
            <div className="glass border border-white/50 rounded-2xl p-6 hover:shadow-xl transition-all duration-300 hover:scale-105">
              <div className="absolute -top-4 -left-4 w-12 h-12 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-500 flex items-center justify-center text-white font-bold text-xl shadow-lg group-hover:scale-110 transition-transform">
                1
              </div>
              <div className="pt-4">
                <h3 className="text-lg font-bold text-slate-900 mb-2">Write Script</h3>
                <p className="text-slate-600 text-sm">
                  Paste your video script or write naturally. The AI automatically detects scenes.
                </p>
              </div>
            </div>
          </div>

          {/* Step 2 */}
          <div className="relative fade-in group" style={{ animationDelay: '0.1s' }}>
            <div className="glass border border-white/50 rounded-2xl p-6 hover:shadow-xl transition-all duration-300 hover:scale-105">
              <div className="absolute -top-4 -left-4 w-12 h-12 rounded-xl bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center text-white font-bold text-xl shadow-lg group-hover:scale-110 transition-transform">
                2
              </div>
              <div className="pt-4">
                <h3 className="text-lg font-bold text-slate-900 mb-2">Review Keywords</h3>
                <p className="text-slate-600 text-sm">
                  AI generates intelligent keywords for each scene. Review and edit if needed.
                </p>
              </div>
            </div>
          </div>

          {/* Step 3 */}
          <div className="relative fade-in group" style={{ animationDelay: '0.2s' }}>
            <div className="glass border border-white/50 rounded-2xl p-6 hover:shadow-xl transition-all duration-300 hover:scale-105">
              <div className="absolute -top-4 -left-4 w-12 h-12 rounded-xl bg-gradient-to-br from-blue-500 to-cyan-500 flex items-center justify-center text-white font-bold text-xl shadow-lg group-hover:scale-110 transition-transform">
                3
              </div>
              <div className="pt-4">
                <h3 className="text-lg font-bold text-slate-900 mb-2">AI Generation</h3>
                <p className="text-slate-600 text-sm">
                  The system generates narration, fetches visuals, and renders your video automatically.
                </p>
              </div>
            </div>
          </div>

          {/* Step 4 */}
          <div className="relative fade-in group" style={{ animationDelay: '0.3s' }}>
            <div className="glass border border-white/50 rounded-2xl p-6 hover:shadow-xl transition-all duration-300 hover:scale-105">
              <div className="absolute -top-4 -left-4 w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 flex items-center justify-center text-white font-bold text-xl shadow-lg group-hover:scale-110 transition-transform">
                4
              </div>
              <div className="pt-4">
                <h3 className="text-lg font-bold text-slate-900 mb-2">Download Video</h3>
                <p className="text-slate-600 text-sm">
                  Preview your Full HD video in the browser and download the MP4 file instantly.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Stats Section */}
      <section className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="glass border border-white/50 rounded-3xl p-8 sm:p-12 lg:p-16">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
            <div className="text-center fade-in">
              <div className="text-4xl sm:text-5xl font-bold gradient-text mb-2">2-5</div>
              <div className="text-slate-600 font-medium">Minutes per Video</div>
            </div>
            <div className="text-center fade-in" style={{ animationDelay: '0.1s' }}>
              <div className="text-4xl sm:text-5xl font-bold gradient-text mb-2">1080p</div>
              <div className="text-slate-600 font-medium">Full HD Output</div>
            </div>
            <div className="text-center fade-in" style={{ animationDelay: '0.2s' }}>
              <div className="text-4xl sm:text-5xl font-bold gradient-text mb-2">100+</div>
              <div className="text-slate-600 font-medium">AI Voices</div>
            </div>
            <div className="text-center fade-in" style={{ animationDelay: '0.3s' }}>
              <div className="text-4xl sm:text-5xl font-bold gradient-text mb-2">Free</div>
              <div className="text-slate-600 font-medium">No Credit Card</div>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24">
        <div className="glass border border-white/50 rounded-3xl p-12 sm:p-16 text-center fade-in">
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-bold text-slate-900 mb-4">
            Ready to Create Your First Video?
          </h2>
          <p className="text-lg text-slate-600 mb-8 max-w-2xl mx-auto">
            Join creators who are automating their video production with AI. No installation required, start creating in seconds.
          </p>
          <Link
            to="/register"
            className="inline-flex items-center gap-3 px-10 py-5 bg-gradient-to-r from-indigo-500 to-purple-500 text-white text-lg font-semibold rounded-xl shadow-xl shadow-indigo-500/50 hover:shadow-2xl hover:shadow-indigo-500/60 transition-all duration-200 hover:scale-105"
          >
            Get Started Now - It's Free
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
            </svg>
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="relative z-10 border-t border-white/50 glass safe-padding-bottom">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 flex items-center justify-center">
                <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
              </div>
              <span className="text-sm text-slate-600 font-medium">
                © 2024 Visay. Built with precision.
              </span>
            </div>
            <div className="text-xs text-slate-400">
              Powered by AI • Designed for creators
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
