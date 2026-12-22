# Visay - AI-Powered Video Generation Platform

Transform scripts into professional videos with AI-powered narration, intelligent asset selection, and seamless rendering.

![Version](https://img.shields.io/badge/version-1.0.0-blue.svg)
![License](https://img.shields.io/badge/license-MIT-green.svg)
![Node](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen.svg)

## ✨ Features

### 🤖 AI-Powered Intelligence
- **Gemini AI** analyzes scripts to generate intelligent keywords and detect entities
- **Narrative understanding** for perfect asset selection and scene context
- **Entity detection** automatically finds historical figures, places, and concepts

### 🎙️ Premium Voice Synthesis
- **100+ Edge TTS voices** - Free neural voices with natural prosody
- **Fish Audio integration** - Premium cloned voices for consistent branding
- **Multi-voice support** - Different voices for different scenes or characters

### 🎨 Visual Asset Generation
- **AI Image Generation** - Cloudflare Workers AI (Stable Diffusion XL, Flux)
- **Character consistency** - Same character across all scenes with seed control
- **Wikimedia Commons** - Real historical photos and entity images
- **Stock photos** - Fallback to Pexels/Unsplash APIs

### 🎬 Professional Video Rendering
- **FFmpeg-powered** - Industry-standard video rendering
- **1920x1080 @ 30fps** - Full HD documentary quality
- **Audio-first architecture** - Perfect lip-sync and timing
- **Multiple modes** - Documentary, Short, Podcast, Explainer, Timeline

### 🎯 Niche Management
- **Reusable configurations** - Save channel-specific settings
- **Custom AI prompts** - Control narrative style and asset selection
- **Voice presets** - Consistent branding across videos
- **Visual preferences** - Define artistic style and image generation

### 📚 Content Library
- **Video organization** - Browse by niche or view all
- **Preview & download** - In-browser video player
- **Storage management** - Track file sizes and usage

## 🚀 Quick Start

### Prerequisites

- Node.js 18+ and npm
- FFmpeg (for video rendering)
- MySQL 8.0+ (for niches, voices, music)

### Installation

1. **Clone the repository**
```bash
git clone https://github.com/yourusername/visay.git
cd visay
```

2. **Install dependencies**
```bash
# Install server dependencies
cd server
npm install

# Install client dependencies
cd ../client
npm install
```

3. **Configure environment**
```bash
# Copy environment template
cd server
cp .env.example .env

# Edit .env with your API keys
nano .env
```

Required API keys:
- `GEMINI_API_KEY` - Google AI Studio (free tier available)
- `CLOUDFLARE_IMAGE_URL` - Your Cloudflare Worker URL
- `CLOUDFLARE_IMAGE_KEY` - Your Worker API key
- `FISH_AUDIO_API_KEY` - Fish Audio (optional, for premium voices)

4. **Set up database**
```bash
# Start MySQL
mysql -u root -p

# Create database
CREATE DATABASE visay_db;

# Run migrations (from server directory)
cd server
node migrations/create-niches-table.js
node migrations/create-voices-table.js
node migrations/create-music-table.js
```

5. **Start the application**

```bash
# Terminal 1: Start backend server
cd server
npm start

# Terminal 2: Start frontend dev server
cd client
npm run dev
```

Visit http://localhost:3000 to see Visay in action!

## 📖 Usage

### Creating Your First Video

1. **Navigate to Create tab**
2. **Write your script** (or paste existing content)
3. **Select niche** (optional - for consistent branding)
4. **Choose voice** (Edge TTS or Fish Audio)
5. **Select video mode** (Documentary, Short, etc.)
6. **Pick asset source** (AI Generated or Stock Photos)
7. **Click "Generate Video"**

The system will:
- Parse your script into scenes
- Generate keywords for each scene
- Create narration audio
- Fetch/generate visual assets
- Render final video at 1920x1080

### Managing Niches

Niches are reusable channel configurations:

1. **Go to Niches tab**
2. **Click "Create New Niche"**
3. **Configure**:
   - Name & icon
   - Custom AI prompts (script, keyword, entity)
   - Default voice & video mode
   - Character description for AI generation
   - Visual style preferences
4. **Save and reuse** for all videos in that channel

### Using AI Generation

For custom AI-generated visuals:

1. **Deploy Cloudflare Worker** (see `DEPLOY_CLOUDFLARE_WORKER_NOW.md`)
2. **Create character description** in niche settings
3. **Select "AI Generated" as asset source**
4. **System generates** consistent character across scenes

## 🏗️ Architecture

### Backend (Node.js + Express)
```
server/
├── src/
│   ├── api/           # REST API routes
│   ├── services/      # Business logic
│   │   ├── image-gen/ # AI image generation
│   │   ├── parser/    # Script parsing (Gemini)
│   │   ├── resource/  # Asset fetching
│   │   ├── tts/       # Voice synthesis
│   │   └── video/     # FFmpeg rendering
│   ├── jobs/          # Job queue management
│   └── lib/           # Utilities
├── migrations/        # Database setup
└── storage/           # Generated assets & videos
```

### Frontend (React + Vite)
```
client/
├── src/
│   ├── pages/         # Landing & Dashboard
│   ├── features/      # Feature-based components
│   │   ├── job/       # Video generation
│   │   ├── library/   # Video library
│   │   ├── niches/    # Niche management
│   │   ├── settings/  # App settings
│   │   └── ...
│   └── lib/           # API client
└── public/            # Static assets
```

## 🔧 Configuration

### Video Modes

- **Documentary** - 1920x1080, wide shots, historical context
- **Short** - 1080x1920, vertical, fast-paced
- **Podcast** - 1920x1080, static backgrounds
- **Explainer** - 1920x1080, educational style
- **Timeline** - 1920x1080, chronological events

### Asset Sources

- **AI Generated** - Cloudflare Workers AI (Stable Diffusion XL)
- **Stock Photos** - Pexels/Unsplash APIs
- **Wikimedia Commons** - Historical photos (auto-detected)

### Voice Providers

- **Edge TTS** - 100+ free neural voices
- **Fish Audio** - Premium cloned voices (requires API key)

## 📝 Environment Variables

See `.env.example` for full list. Key variables:

```bash
# Database
MYSQL_HOST=localhost
MYSQL_USER=root
MYSQL_PASSWORD=your_password
MYSQL_DATABASE=visay_db

# AI Services
GEMINI_API_KEY=your_gemini_key
CLOUDFLARE_IMAGE_URL=https://your-worker.workers.dev
CLOUDFLARE_IMAGE_KEY=your_worker_key

# Optional Premium Services
FISH_AUDIO_API_KEY=your_fish_audio_key

# Storage
STORAGE_PATH=./storage
```

## 🚢 Deployment

See `PRODUCTION_DEPLOYMENT_GUIDE.md` for comprehensive deployment instructions covering:

- Authentication & user management
- Rate limiting & quotas
- Job queue system (Bull + Redis)
- Cloud storage (Cloudflare R2 / AWS S3)
- Database migration (file-based → MySQL)
- Monitoring & error tracking
- Security best practices
- Cost estimates & scaling strategies

Quick deployment options:
- **Single VPS** - DigitalOcean/AWS ($50/month)
- **Separated Services** - API + Workers ($200/month)
- **Serverless** - AWS Lambda (variable cost)

## 🎨 Branding

Visay uses a modern glassmorphism design with:
- **Colors**: Indigo → Purple → Pink gradient
- **Typography**: Inter (body), JetBrains Mono (code)
- **UI Style**: Glass effects, smooth animations, mobile-first

See `VISAY_BRANDING_COMPLETE.md` for brand guidelines.

## 📚 Documentation

- **[Production Deployment Guide](./PRODUCTION_DEPLOYMENT_GUIDE.md)** - How to deploy publicly
- **[Visay Branding Guide](./VISAY_BRANDING_COMPLETE.md)** - Brand identity & assets
- **[Cloudflare Worker Setup](./DEPLOY_CLOUDFLARE_WORKER_NOW.md)** - AI image generation setup
- **[Changelog](./CHANGELOG.md)** - Version history & updates

## 🤝 Contributing

Contributions welcome! Please:

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## 📄 License

MIT License - see LICENSE file for details

## 🙏 Acknowledgments

Built with:
- [Gemini AI](https://ai.google.dev/) - Script parsing & intelligence
- [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/) - Image generation
- [Edge TTS](https://github.com/rany2/edge-tts) - Voice synthesis
- [FFmpeg](https://ffmpeg.org/) - Video rendering
- [React](https://react.dev/) - Frontend framework
- [Tailwind CSS](https://tailwindcss.com/) - Styling

## 📞 Support

- **Issues**: [GitHub Issues](https://github.com/yourusername/visay/issues)
- **Documentation**: See docs folder
- **Email**: your-email@example.com

---

**Built with ❤️ by Sisay** | **Version 1.0.0** | **© 2024 Visay**
