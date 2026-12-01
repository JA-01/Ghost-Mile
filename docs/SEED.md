# Ghost Mile: the demo road

Route 66 in Arizona, Seligman to Kingman: the longest unbroken stretch of the old road (about 86 miles). Mile 0 is Seligman. All voices below are fiction written for the demo and stored with `seeded: true`.

Agent A turns this file into `server/seed/places.json`, `server/seed/ghosts.json` and `server/seed/route.json`.

## Route

OSRM, fetched once by `server/scripts/build-route.ts`, written to `server/seed/route.json`:

```
https://router.project-osrm.org/route/v1/driving/-112.8776,35.3256;-113.2290,35.5281;-113.4253,35.5291;-113.7254,35.3699;-114.0530,35.1889?overview=full&geometries=geojson
```

The waypoints (Seligman, Grand Canyon Caverns, Peach Springs, Hackberry, Kingman) force the route onto AZ-66 instead of I-40. The script checks the length is between 80 and 95 miles and fails otherwise.

## Places

Coordinates are approximate; the build snaps each one to the route, computes its mile, and fails if a place is more than 400 m off the road. `mile-50` is defined by its mile only.

| id | name | lat, lng | radius (m) |
|---|---|---|---|
| `seligman` | Seligman | 35.3256, -112.8776 | 1200 |
| `caverns` | Grand Canyon Caverns | 35.5281, -113.2290 | 700 |
| `peach-springs` | Peach Springs | 35.5291, -113.4253 | 1200 |
| `mile-50` | Mile 50 | mile 50 | 800 |
| `hackberry` | Hackberry | 35.3699, -113.7254 | 700 |
| `kingman` | Kingman | 35.1889, -114.0530 | 1500 |

## Audio effect presets

IDs come from `GET /v1/audio-effects/catalog` on this account (filters: `old_radio`, `robot`, `cheap_microphone`, `phone`, `low_quality_phone`, `bright_phone`; environments: `small_room`, `big_room`, `hall`, `tunnel`, `street`, `valley`, `forest`; noise: `call_center`, `cafe`, `city`, `keyboard`).

| Preset | `audioEffects` | Sounds like |
|---|---|---|
| `car` | `{ filterPresetId: 'cheap_microphone', environmentId: 'small_room', sendLevel: 0.25 }` | phone memo in a parked car |
| `roadside` | `{ filterPresetId: 'bright_phone', environmentId: 'valley', sendLevel: 0.35, distance: 0.15 }` | standing outside in open desert |
| `cavern` | `{ environmentId: 'tunnel', sendLevel: 0.7 }` | underground |
| `town` | `{ filterPresetId: 'bright_phone', environmentId: 'street', backgroundNoiseId: 'city', sendLevel: 0.3 }` | on a main street |
| `store` | `{ filterPresetId: 'cheap_microphone', environmentId: 'small_room', backgroundNoiseId: 'cafe', sendLevel: 0.3 }` | inside a busy general store |

TTS for every clip: model `eleven_v4`, `outputFormat: 'mp3_44100_128'`, `voiceSettings: { stability: 0.35, similarityBoost: 0.75 }`, `languageCode` `ja` for the Japanese ghost and `en` otherwise. The **text** column below is sent as-is (audio tags included); the stored transcript is the same text with tags stripped.

Arrival sound, `web/public/sfx/arrival.mp3`: model `eleven_text_to_sound_v3`, `durationSeconds: 3`, `promptInfluence: 0.6`, text "A soft swell of analog car radio static that settles into a warm, low, distant hum at night. No music, no voice."

## Ghosts

Dates are absolute ISO (UTC) or relative to the moment `seed`/`reset` runs (`-17h`, `-28d`, `+183d`). Voice ids are premade voices available on the free tier. The Keeper uses River (`SAz9YHcvj6GT2YYXdXww`), which no ghost uses.

### Seligman

**`g_sel_roadtrip`**: root. `2024-06-09T04:40:00Z`. Lifetime memory. Themes: beginnings. Language eng. Voice Will `bIHbv24MWmeRgasZH58o`. Preset car.
> [laughs] Okay. First road trip ever. I'm nineteen, the car is older than me, and the guy at the gas station just told me this is where the old road starts making sense. I don't know what that means yet. I'll tell you at the other end.

**`g_sel_father`**: root. `2022-10-03T14:15:00Z`. Memory. Themes: family, loss. eng. Voice Matilda `XrExE9yKIg1WjnnlVkGX`. Preset town.
> My dad drove a delivery truck through here for twenty-two years. He always said this town was the last place a person could get a decent breakfast. He passed in August. [pause] The breakfast is still decent, Dad.

**`g_sel_japanese`**: root. `2025-10-19T23:30:00Z`. Memory. Themes: family, beginnings. Language jpn. Voice Jessica `cgSgspJ2msm6clMCkdW9`. Preset town.
> 初めてのアメリカです。子どもの頃、父が若い頃にここで撮った写真をよく見せてくれました。今、私はその写真の中に立っています。

English, for this doc only (the Keeper translates from the transcript): "My first time in America. When I was a child, my father often showed me photos he took here when he was young. Now I'm standing inside that photo."

### Grand Canyon Caverns

**`g_cav_trucker`**: root. `2023-07-27T09:50:00Z`. Memory. Themes: strange. eng. Voice Bill `pqHfZKP75CvOlQylNhV4`. Preset car.
> Two in the morning, I'm hauling produce west, and there's a man standing by the caverns sign in a full suit. No car. No bag. He waves like he knows me. I didn't stop. [pause] Twenty years driving, and that's the one I still think about.

**`g_cav_1998`**: root. `2025-05-11T20:05:00Z`. Memory. Themes: family, home. eng. Voice Chris `iP95p4xoKVk53GoZ742B`. Preset cavern.
> My dad brought me down into these caverns in 1998. I was seven. I remember the cold, and him saying, listen, you can hear how big it is. I brought my own kid today. She said the exact same thing.

**`g_cav_reply`**: thread `g_cav_1998`, answers `g_cav_1998`. `2026-02-14T17:20:00Z`. Memory. Themes: family, gratitude. eng. Voice Sarah `EXAVITQu4vr4xnSDxMaL`. Preset roadside.
> I heard your message about 1998. My mom brought me here that same summer. Maybe we were on the same tour. [softly] I hope your dad knows you remember.

### Peach Springs

**`g_ps_hometown`**: root. `2024-09-15T05:10:00Z`. Memory. Themes: leaving, home. eng. Voice Laura `FGY2WhTYpPnrIDTdsKH5`. Preset car.
> I think I'm going to leave my hometown. [shaky breath] Everyone I love is here, and I'm still going. I'm terrified. If you're hearing this, I either did it or I didn't, and I don't know which one I'm hoping for.

**`g_ps_reply1`**: thread `g_ps_hometown`, answers `g_ps_hometown`. `2025-03-03T01:45:00Z`. Memory. Themes: leaving, advice. eng. Voice Roger `CwhRBWXzGAHq8TQ4Fs17`. Preset roadside.
> To the person who was terrified. I left mine from this exact stretch of road, fourteen years ago. It was the best decision I ever made, and it hurt every single day of the first year. Both of those are true.

**`g_ps_reply2`**: thread `g_ps_hometown`, answers `g_ps_reply1`. `2026-08-22T03:30:00Z`. Memory. Themes: leaving, beginnings. eng. Voice Liam `TX3LPaxmHKxFdv7VOQHJ`. Preset car.
> I heard both of these last year, parked right here, and I turned around and went home. This time I didn't turn around. [laughs softly] Okay. Okay. I'm doing it.

**`g_ps_tonight`**: root. `-17h`. Lifetime **ephemeral** (fades 7 hours after `reset`). Themes: advice. eng. Voice Callum `N2lVS1w4EtoT3dr4eOWO`. Preset roadside.
> Whoever's out here tonight: pull off past the next bridge and kill your headlights for one minute. You'll see why. This one's only for today.

### Mile 50

**`g_m50_gas`**: root. `-28d`. Lifetime **echo** (fades 2 days after `reset`; shows under "fading soon"). Themes: warning. eng. Voice Adam `pNInz6obpgDQGcFmaJgB`. Preset roadside.
> Practical ghost here. If your gas light came on before this point, turn back to Peach Springs. There's nothing you can count on between here and Kingman but beautiful, empty nothing.

**`g_m50_brother`**: root. `2025-12-07T06:30:00Z`. Memory. Themes: regret, family. eng. Voice Brian `nPczCjzI2devNBz1zQrb`. Preset car.
> My brother and I had the worst fight of our lives right about here. I said something I can't take back. We drove the rest of the way to Kingman without a word. [pause] That was eight years ago. We still haven't really talked.

**`g_m50_reply`**: thread `g_m50_brother`, answers `g_m50_brother`. `2026-04-09T15:10:00Z`. Memory. Themes: regret, advice. eng. Voice Alice `Xb7hH8MSUJpSbSDYk0k2`. Preset roadside.
> Call him. I didn't call mine, and now I can't. I'm not saying that to scare you. I'm saying it because I'd give anything to have your problem.

### Hackberry

**`g_hb_friday`**: root. `2025-08-02T00:55:00Z`. Memory. Themes: love, solitude. eng. Voice Eric `cjVigY5qzO86Huf0OWal`. Preset car.
> I used to drive this stretch every Friday to see her. Four hours each way. We broke up eleven years ago. [pause] I still take this road sometimes. Nobody's waiting at the end of it now. I just like that it's the same.

**`g_hb_capsule`**: root. `-182d`. Sealed until `+183d`. Memory. Themes: beginnings. eng. Voice Bella `hpp4J3VqNfWAUOO0d1Us`. Preset store.
> Hi, future person. I'm sealing this for one year, because I've just decided to start over, and I want someone to know what it sounded like the day I chose to. By the time you hear this, I'll know if it worked. You won't. That feels fair.

**`g_hb_stranger`**: root. `2026-01-19T02:40:00Z`. Memory. Themes: solitude, advice. eng. Voice Lily `pFZP5JQG7iQjIQuC4Bku`. Preset store.
> If you're driving tonight because you can't sit still at home, me too. You don't have to fix anything by the end of this road. You just have to get to the end of it.

### Kingman

**`g_km_end`**: root. `2024-06-10T01:20:00Z`. Memory. Themes: beginnings, gratitude. eng. Voice Will `bIHbv24MWmeRgasZH58o` (the same traveler as `g_sel_roadtrip`, a day later). Preset town.
> It's me again, from Seligman. The nineteen-year-old. [laughs] Okay, I get it now. The old road doesn't make sense. It makes you slow down until you do. Kingman. I made it.

## What the seed is built to show

| Demo beat | Ghosts |
|---|---|
| A conversation across years | `g_ps_hometown` → `g_ps_reply1` → `g_ps_reply2` (2024, 2025, 2026) |
| Translation by the Keeper | `g_sel_japanese` |
| Story discovery across places | `g_sel_roadtrip` and `g_km_end` (same traveler, both ends of the road); `g_sel_father`, `g_sel_japanese`, `g_cav_1998` (fathers on this road) |
| "You have to go there to hear it" | `g_cav_trucker`, asked about from Peach Springs |
| Ephemeral ghost fading | `g_ps_tonight`, demo clock +1 day |
| Fading soon on the dashboard | `g_m50_gas` |
| Time capsule opening | `g_hb_capsule`, demo clock past its seal date |
| An answer to a stranger | `g_m50_brother` → `g_m50_reply`, `g_cav_1998` → `g_cav_reply` |
