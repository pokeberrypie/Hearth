# Hearth 0.2.7

Everything since 0.2.4. The Android app is build 182; the Windows app is the same code.

**Install:** on Android, `hearth-v0.2.7.apk` (it installs over your current Hearth and keeps your library). On
Windows, `HearthSetup.exe` (installs with shortcuts and an uninstaller) or `Hearth.exe` (runs as it is). Hearth is
not signed with a paid certificate, so Windows may say it "protected your PC": choose **More info → Run anyway**.
Your chats, characters and settings are kept apart from the program and carry over.

## Story World

- **The Chronicle**: what has happened in a chat — the date, events, how everyone is, bonds, factions with their own
  coats of arms, threads — kept by **the Steward**, a quiet second model that reads the story and checks each line
  against it. Your own calendars, time skips that move the date, and dates the Steward asks about before taking.
- **The Living World**: people offstage want things and act on them — schemes rolled for success and for whether they
  left a trace, news that travels to your character and arrives in the story, threats that come in as scenes, and
  **Whispers & Rumours** that spread along the story's own ties. It runs at the **Tabletop** too, where your
  difficulty sets how hard the world is and danger comes as something for the dice.
- **The Apocrypha**: stories not yet told — scenes laid out, played, and followed by the narrator.
- The narrator remembers: Chronicle events and bond history are recalled when they matter.
- Fixed lately: news no longer cut off mid-word; unborn children, dragons' bones and the dead no longer hear, spread or
  get blamed for rumours (and a **Not a person** / **Dead** button for anything Hearth misses); a story that stays on
  one day still has a living world.

## Talking to Hearth

- **Calls**: talk to a character hands free — you speak, they answer aloud — through ElevenLabs.
- **Read aloud**: a ▶ on every message.
- **Voices**: a voice for every character, for the narrator and for you, set in one list from the cast; the
  ElevenLabs model (Eleven v4 and v4 Turbo included) and how steady the voice is.

## Group chats

- Choose who answers: the quietest, down the list, or **the first one named in the latest message** — and naming
  nobody, whoever you are answering. A face tapped in the cast bar is for one reply.
- Drag the cast into order; a new reply is read in its own character's voice.

## The room

- **Music**: your own songs under the story, a playlist per chat, from the ♪ in the top bar; it dips while a voice
  speaks.
- **Message styles**: Hearthside and Banner, with the portrait set into the message.
- **A new loading screen**: the inside of a stone hearth, a woodpile, and a fireball that circles and bursts.
- Connection opens on the writing model, with Voice and Computer folded away.

## Playing together and everywhere

- Shared tables: the whole party in fights, the host taking turns, guests loading fast.
- **Desk mode**: your computer, using the library on your phone.
- **Local models**: on the phone, on your home network, or offline.
- Presets and regex round-trip with SillyTavern; lorebooks and loose files import whole.

## Under the hood

- Backups stream and can be restored by Hearth itself; a damaged library is rebuilt, not refused.
- Exports save on the phone; dialogs answer there.
- Many audits across Story World, saving, the phone and importing — with over 1,480 automated tests.
