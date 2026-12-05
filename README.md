# Black Bull Studio

AI-powered meme creation platform for the Black Bull ecosystem. Create, edit, share, and discover memes with AI tools, community challenges, and creator leaderboards.

## Project setup

### Available scripts

- `npm install`
- `npm run dev`
- `npm run build`
- `npm run start`
- `npm run lint`

### Environment variables

Create a `.env.local` file with the following values:

```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
OPENAI_API_KEY=
```

### Structure

- `app/` — Next.js App Router pages and layouts
- `components/` — shared UI components
- `lib/` — reusable client and utility libraries
- `hooks/` — shared custom React hooks
- `services/` — backend integration services
- `types/` — TypeScript types and interfaces
- `public/` — static assets
- `styles/` — utility styles and theme files

Foundation: This repository has been initialized with a production-ready Next.js + TypeScript + Tailwind CSS setup, including Supabase and OpenAI integration points.

