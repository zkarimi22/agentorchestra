# agentorchestra

this is my real agent orchestra project. mit, shout out to strudel homies who built a fire js similar music language. do whatever you want with this.

## what it is

every ai startup has a musical name (orchestra, conductor, composer, symphony...) and literally none of them actually make music. so this is a nextjs app connected to [strudel](https://codeberg.org/uzu/strudel) where you conduct a lineup of ai models live with your webcam and voice.

- bring your own openrouter api key right on the start screen — it is never saved on any server and stays strictly in your own browser
- tap the wave icon above your webcam once to lock continuous voice conducting on (tap again to mute red)
- say things like `"at 45, sonnet 5.5 solo"`, `"okay luna solo at 120"`, `"all back on at 160"`, `"add piano melody"`, or `"switch triangle to hypnotic arpeggio"`
- everything syncs to a silent master bpm grid (`setcpm`) and the second-based time clock in the top right corner
- includes native in-app video + mixed-audio recording (voice + orchestra audio, works on iphone chrome and desktop)

## setup

1. clone & install:

```bash
git clone https://github.com/zkarimi22/agentorchestra.git
cd agentorchestra
npm install
```

2. copy `.env.example` to `.env.local` and drop in your brandfetch key:

```bash
cp .env.example .env.local
```

- `BRANDFETCH_API_KEY` — from [brandfetch](https://developers.brandfetch.com) for pulling the ai model company logos
- openrouter api keys are entered by the user in the browser ui (never stored server-side)

3. run it:

```bash
npm run dev
```

open `http://localhost:3000` (use https or localhost so your browser allows webcam + mic).

## license

mit — do whatever you want with this. strudel packages (`@strudel/core`, `@strudel/webaudio`, `@strudel/soundfonts`) are agpl-3.0, shout out to the strudel crew.
