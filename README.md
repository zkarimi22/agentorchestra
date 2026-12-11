# agentorchestra

this is my real agent orchestra project. mit, shout out to strudel homies who built a fire js similar music language. do whatever you want with this.

## what it is

every ai startup has a musical name (orchestra, conductor, composer, symphony...) and literally none of them actually make music. so this is a nextjs app connected to [strudel](https://codeberg.org/uzu/strudel) where you conduct a lineup of ai models live with your webcam and voice.

- tap the wave icon above your webcam to duck the audio and tell the orchestra what to do
- say things like `"at 45, sonnet 5.5 solo"`, `"okay luna solo at 120"`, `"all back on at 160"`, or `"add mistral on piano"`
- everything syncs to the second-based time clock in the top right corner

## setup

1. clone & install:

```bash
git clone https://github.com/zkarimi22/agentorchestra.git
cd agentorchestra
npm install
```

2. copy `.env.example` to `.env.local` and drop in your keys:

```bash
cp .env.example .env.local
```

- `OPENROUTER_API_KEY` — from [openrouter.ai/keys](https://openrouter.ai/keys) so each ai model can actually conduct and write live strudel js patterns (timing commands like solo/mute/all back on still work locally without a key)
- `BRANDFETCH_API_KEY` — from [brandfetch](https://developers.brandfetch.com) for pulling the ai model company logos

3. run it:

```bash
npm run dev
```

open `http://localhost:3000` (use https or localhost so your browser allows webcam + mic).

## license

mit — do whatever you want with this. strudel packages (`@strudel/web`, `@strudel/soundfonts`) are agpl-3.0, shout out to the strudel crew.
