# OpenDive

Say or type what you want, and it does it on your computer with your mouse and keyboard, in any app.
An AI you already have an account with does the thinking: Claude, ChatGPT or Gemini.

<p align="center"><img src="pictures/36-pet-working-on-light.png" alt="The logo and its bar while it works"></p>

OpenDive is a small floating logo with one line of glass below it that says what is going on. Everything else is in a window, like in any other app. It is open source and has no server of its own.

It runs [on a Mac](#start-on-a-mac) and [on Windows](#start-on-windows), where it looks and works the same.

![The window](pictures/40-desk-home.png)

## Start on a Mac

1. Download [OpenDive.dmg](https://github.com/rishabhhgit/OpenDive-Computer-Use-Agent/releases/latest/download/OpenDive.dmg), open it and drag OpenDive onto Applications.
2. Open it. macOS says that it could not check the app, because this project is not registered with Apple. If you trust it, choose **Done**, open System Settings > Privacy & Security, scroll down and choose **Open Anyway**. You do this once. Otherwise build it yourself, see below.

You need macOS 26 or later, a Mac with Apple's own processor (M1 or later), and one of the three AI programs below, or let OpenDive install one for you.

Or build it on your own Mac, so that there is no finished program to trust. For that you need Node.js 24 or later and Apple's command line tools (`xcode-select --install`). Then run this in the Terminal:

    curl -fL https://github.com/rishabhhgit/OpenDive-Computer-Use-Agent/releases/latest/download/opendive.tar.gz | tar xz && cd opendive && npm start

If you already have this folder, `npm start` in it is enough. This takes about a minute and puts OpenDive into the Applications folder of your home folder. Use one of the two ways, not both: macOS would take them for two different apps and ask for its permissions each time.

The first page of the window shows what is still missing: your AI account, how much it may do, and what macOS has to allow, which is Screen Recording, Accessibility and, if you want to talk, the Microphone.
You do this once. macOS may close the app when you allow something. It then comes back to this page by itself.

## Start on Windows

1. Download [OpenDive-Setup.exe](https://github.com/rishabhhgit/OpenDive-Computer-Use-Agent/releases/latest/download/OpenDive-Setup.exe) and open it. It installs for you alone and needs no administrator.
2. Windows warns about it, because this project has no certificate for signing Windows apps. If you trust it, click **More info**, then **Run anyway**. Otherwise [build it yourself](#commands).
   If it says that **Smart App Control** has blocked it, there is no such button. On such a PC no app runs that is neither signed nor well known, and you can only switch that off for the whole PC (Windows Security > App & browser control). Do that only if you are fine with losing this protection.
3. The first page of the window shows what is still missing: your AI account, how much it may do, the microphone, and its ears for Hindi and English, which are loaded once (750 MB).

You need Windows 11, or Windows 10 from version 2004 on, and a PC with an x64 processor.

What is different there:

* Windows does not let any app click in windows that run as administrator, and nobody but you can answer its own security questions. There OpenDive stops and tells you.

Every change is built and tested on a real Windows on GitHub: clicking, typing, drawing, speech and the installed app itself. It is new and has not run on many different PCs yet, so please open an issue if something does not work on yours.

## Updates

OpenDive looks for a new version when it starts and every five minutes, on the Mac and on Windows. It downloads it, and builds it if you have built the app yourself, while you go on working. On Windows this works from version 1.0.9 on. Then a dot appears on the tab of the settings, and a button there says **Restart to Update**. It takes a few seconds, and your settings and what you allowed in macOS stay as they are.
Nothing is replaced before you press the button, and never during a task. Only versions signed by the maker of your copy are taken.
If Windows or a virus scanner does not let an update install itself, OpenDive stays as it is, says so in the settings and shows you the download.

To publish a version, commit your changes and run `npm run release` (or `npm run release 1.2.0`). It tests the engine, builds the app once the way the others will, signs it and puts it on GitHub. There the app for Windows is built and tested, which takes about ten minutes. Until then nobody gets the version, and then everybody does, on both systems at the same moment. If you have to stop meanwhile, `npm run release finish` goes on.
The key that signs updates is in `~/.config/opendive/release-key.pem`, and the certificate of the finished Mac app in the folder `mac` beside it. Keep a copy of the whole folder `~/.config/opendive`: without the key, the apps that are out there cannot be updated any more, and without the certificate everybody has to allow the app everything again. If you publish your own version of OpenDive, change `updates` in `package.json` to your repository and empty its `key`.

## Use

| | |
|---|---|
| Show or hide it | Control + Space, from anywhere (you can change it in the settings) |
| Talk | Click the logo or the microphone and speak [your language](#languages), also mixed. You never choose one. A short pause sends what you said |
| Open a file | "Open the resume on my desktop", "mera Aadhaar card kholo". It searches the whole computer by name, also if you do not remember it exactly. The first time macOS asks whether OpenDive may look into your folders |
| Mute the microphone | Click the square on the bar while it listens. It turns into a microphone, and one click on that unmutes it. Also with a right click on the logo, and in the menu of the app |
| Type | Click the words in the bar, or write into the window, and press Return |
| Change direction | Just say or type it while it works |
| Stop | Say "stop", "ruko", "bas" or the word for it in your language, press the black button, or press Esc twice |
| Work beside it | Go on using the mouse and keyboard. It lets you finish a click or a word, then does its step in its own app and brings that back to the front if you were in another one |
| Move it | Take it anywhere: at the logo, the bar, the pet or a card. It stays where you leave it. A right click on it has "Back to the Top" |
| Close it | The bar, every card and the window have a cross |
| Settings | Point at the logo and click the gear, or open the app from the Dock. On Windows: from the Start menu |

What you say is never shown, neither while you speak nor afterwards. While it listens you see a wave, and "Got it" once it has understood.

With **complete** access it does what you say at once and never asks, also when it sends, deletes or buys something. Say "stop" or press Esc twice to interrupt it. With **limited** access a countdown of a few seconds gives you time to say no before such a step.

The window has a line to type or speak, your accounts, your pet and the settings. OpenDive keeps no list of what you asked for.
The agent works in whatever app is in front, so the window moves out of the way when a task starts, and the bar shows how it is going.

## Languages

It finds out by itself which language you speak, sentence by sentence, and answers in the same one.

* **On a Mac, 41:** Hindi, English, Marathi, Malayalam, Tamil, Telugu, Kannada, Bengali, Gujarati, Punjabi, Odia, Nepali, Urdu, Spanish, Portuguese, French, Italian, German, Dutch, Swedish, Danish, Norwegian, Finnish, Estonian, Polish, Czech, Slovak, Croatian, Romanian, Hungarian, Bulgarian, Greek, Russian, Ukrainian, Turkish, Arabic, Hebrew, Vietnamese, Chinese, Japanese and Korean. The last 28 need the second listener, which loads by itself when you first talk.
* **On Windows:** Hindi and English for now, and both mixed.

It is best at Hindi, English and both mixed. In the others it mishears more, and the AI works out what you meant. You can also type in any language your AI knows.

## The logo

![The logo in its moods and colours](pictures/51-logo.png)

OpenDive itself is a fluffy little diver. It looks at your pointer, blinks, hops when you click it and laughs when you stroke it. It holds a hand to its ear while it listens, shows with its arms and eyes what it does while it works, and raises its hand when it needs you.
Its fur was painted hair by hair by a program in this repository, `scripts/figure.swift`. It has the colour of skin from the start, and it also comes in white and in five other colours.

## Your pet and your glass

![The pets](pictures/50-pets.png)

An otter sits next to the logo from the start. Choose another of the eight animals, its fur, something for it to wear and a name, or no pet at all. It looks at your pointer, listens when you talk, dives out and swims next to the agent's pointer while it works, cheers when a task is done, and falls asleep when nothing happens. Stroke it, press it for a trick, or give it a treat.
The glass is white with dark text. You can make it dark, give it and the logo one of seven colours, and say what the app calls you. All of this stays on your computer.

## Accounts

OpenDive does not talk to any AI company itself. Each company has its own command line program, and that program signs you in, keeps the sign-in and talks to the company. OpenDive starts it, unchanged, and never sees a password, a code or a token.

| | Program | Made by |
|---|---|---|
| Claude | Claude Code | Anthropic |
| ChatGPT | Codex | OpenAI |
| Gemini | Antigravity CLI (`agy`) | Google |

If a program is missing, the Accounts page offers to download it from its company and run that company's installer. Nothing is installed without you pressing the button.

Two things to know:

* **Claude.** Claude Code can sign in with an API account from the Claude Console, which is billed by use, or with a Claude plan. Anthropic asks developers of apps that use Claude to have their users sign in with API accounts, and does not permit third-party apps to offer sign-in with a Claude plan or to route requests through plan credentials for their users. OpenDive therefore lists the API account first, and it only ever opens Claude Code's own, unchanged sign-in. If you publish a product built on this code, read Anthropic's [legal and compliance page](https://code.claude.com/docs/en/legal-and-compliance) first and ask Anthropic if in doubt.
* **Gemini.** With a personal Google account, Google may use what you send, including pictures of your screen, to improve its products, and people may review it. You can turn that off in the settings of Antigravity. OpenDive tells you this before you sign in. Its program takes no larger pictures from a tool, so OpenDive puts the last three pictures of the screen into a folder of its own that only you can read, lets Gemini open just those, and deletes them when Gemini is closed.

OpenDive is an independent project. It is not made, endorsed or supported by Anthropic, OpenAI or Google, and their names are used only to say which accounts work.

## Access and safety

* **Complete**: does what you say in every app without asking, also sending, deleting and buying.
* **Limited**: asks before Terminal, System Settings and code apps, and waits a few seconds for a no before it sends, deletes or buys something.
* **Off**: does nothing.

Password managers and Keychain Access are never opened, and they are cut out of every picture of the screen.
The AI gets four tools: look at the screen, do steps with mouse and keyboard, find files by their names, and draw. It has no terminal, and it never reads what is in a file: it only opens it for you. When you ask for a file, the names, folders and dates of the ones that fit go to the AI. Hidden files, system folders and files that hold passwords are never found.
It does not listen or act while the screen is locked.

A computer agent can make mistakes, and text on a web page or in a message can try to trick any agent. Stay nearby, and start with Limited access if you are unsure.

## What leaves your computer

Speech is turned into text on your own computer. On a Mac two recognizers do that: Apple's, and a second one that is loaded once when you first talk (780 MB, not over a phone's hotspot, and you can switch it off). Two of them seldom mishear the same word, so where they differ the AI gets both readings and works out what you said. A small third model only names the language. On Windows it is the same second model, and a more exact one joins it on quick PCs. The sound itself never leaves your computer. The text of your instructions goes to the AI you chose, through its company's program. While it works, so do pictures of the main screen, the name of the app in front, the title of its window, and the names of its buttons and fields.
To look for updates, the app asks GitHub for the newest version. It sends nothing about you or your computer with that, but GitHub sees your internet address, as with any page.
Nothing goes anywhere else. There are no analytics and no accounts with OpenDive.

## Commands

    npm start          build if something changed, and open it
    npm run stop       quit it
    npm run remove     delete the app, its settings and its permissions
    npm test           all tests. Nothing real is clicked, typed or asked
    npm run typecheck  check the TypeScript (run "npm install" once before)
    npm run release    publish a new version, which everybody gets as an update
    npm run windows    on Windows: build the app and its installer into windows/dist/out
    npm run pictures   draws the logo, its cards and the window in every state into the folder "pictures"

The Windows app needs Node.js 24 and the [.NET SDK](https://dotnet.microsoft.com/download) to be built. With Visual Studio or its build tools the installer also brings the C++ files along that speech needs on some PCs.

macOS ties its permissions to the signature of an app. The first start therefore makes a certificate for this Mac and signs the app with it, so what you allowed should last when the app changes and is built again.
The certificate lies in a keychain of its own, in the folder with the app's data. Your other keychains are not touched, and nothing is told to trust it. It does not protect you from programs that already run under your name: such a program could read it and pass for OpenDive, just as it could change the code in this folder.

## How it is made

* `native/`: the Mac app in Swift and SwiftUI, compiled with Apple's command line tools alone. The logo with its bar and cards, the window, the pet, listening, seeing the screen, the mouse and the keyboard.
* `engine/`: TypeScript, run by Node directly and without any packages. Talks to the AI programs and decides what may happen. It is the same on both systems.
* `windows/`: the Windows app, made with Electron. `app/` has its windows and what it does, `ui/` its pages, and `hands/` (C#) the program that sees the screen and uses the mouse and keyboard. It uses the .NET that comes with Windows.
* `art/`: the painted parts of the logo.
* `scripts/`: builds the app, draws its icon and the pictures.
* `test/`: stand-ins for the three AI programs and for the screen, so the tests need no account and touch nothing. For a few seconds they put windows on the desktop, behind all others.

The app starts the engine, and they talk over its input and output, one JSON object per line.
Settings, the log and the speech model are in `~/Library/Application Support/OpenDive`, and on Windows in `%LOCALAPPDATA%\OpenDive`. On a Mac your pet and your look are in the app's preferences.

## Contributing

Issues and pull requests are welcome. Please run `npm test` and `npm run typecheck` before you send one, and say what you tried it with.
The code is meant to stay small: no packages at run time, no build system beyond `swiftc`, and comments that say why.

## Licence

[MIT](LICENSE)

The speech models are not part of this repository. The app loads them from Hugging Face when you use speech, in the form that the authors of transcribe.cpp have made of them: [Nemotron 3.5 ASR](https://huggingface.co/nvidia/nemotron-3.5-asr-streaming-0.6b) by NVIDIA (OpenMDW 1.1), [Qwen3-ASR](https://huggingface.co/Qwen/Qwen3-ASR-1.7B) by Alibaba (Apache 2.0) and [VoxLingua107 ECAPA-TDNN](https://huggingface.co/speechbrain/lang-id-voxlingua107-ecapa) by SpeechBrain (Apache 2.0), all run by [transcribe.cpp](https://github.com/handy-computer/transcribe.cpp) (MIT).
