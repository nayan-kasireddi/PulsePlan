# Live demo: exact steps and script (≈ 2:30)

**The one idea to land:** you type what you want to do, and Pulse Plan uses your own band data and
check-ins to say **yes / maybe / not today**, finds the time, and moves your bedtime to match.

Words in **bold** are the exact buttons and labels on screen. Numbers in `[brackets]` are whatever your
screen shows on the day: read them off, don't memorise them.

---

## Part 1: setup (do this before you're called up)

### 30 minutes before
1. Open the site on the laptop you'll present from. Sign in with **your account** (the one linked to your band).
2. On **Home**, tap **Morning check-in** and answer honestly. Move **Ready to exercise?**, **Sleepy?**, **Sore?**,
   **Stressed?**, then save. "You said" now shows a number next to the model's prediction.
3. Go to **Plan** → **Have to do** → Type **Class**, name it `Class`, today from **2:00 pm to 3:30 pm** → save.
   Then press **Save and update reminders**. This gives "after class" a real meaning.
4. Go back to **Home**, type **45 min run after class**, press **Find a time**, and read the verdict.
   - If it says **Maybe, with caution** or **Not today**, that's your demo activity. 
   - If it says **Yes, go for it**, try **gym for an hour**. Use whichever gives a caution (it's the better story).
   - Close the card with the **×**. Don't press **Add to my day** yet.
5. **Backup tab:** open a private/incognito window → same site → **Explore with demo data** → **Skip intro** →
   click through setup → **Open my day**. This demo athlete has 12 synthetic check-ins, so its
   **Predicted readiness** shows the model fully personal, with its accuracy. Leave it open on Home.

### 2 minutes before
6. In your account tab, **reload Home**. This wakes the model server, which sleeps when idle and can take up to
   about 50 s. Wait until **How you're doing today** shows its tiles.
7. Scroll to the very top. Browser zoom about 110%. Turn off notifications. Close every other tab except the backup.

---

## Part 2: the script

Each step lists what to **do** first, then what to **say**. About 150 spoken words per minute.

### 0:00–0:20 · The hook
**Do:** stay at the top of Home (greeting, **In bed by**, band image).

> "Hi, we're Pulse Plan, a planner backed by your biometrics.
> Wearables like Sensor Bio give you great numbers: sleep, HRV, resting heart rate, recovery.
> But at three in the afternoon, the question you actually have is: *should I go for that run tonight,
> and when should I go to bed after it?* Pulse Plan answers that."

### 0:20–0:40 · Bedtime from your own data
**Do:** point at **In bed by `[9:30 pm]`**, then click **Why this time?** so the reasons open.

> "It starts from one thing I tell it: when I have to wake up.
> From that and my last week of sleep on the band, it suggests how much sleep I need, `[8 h 45]` here
> because my recent nights were short, and works back to a bedtime and a wind-down time."

### 0:40–1:15 · How you're doing today
**Do:** scroll down to **How you're doing today**. Point at each tile left to right as you say it.

> "This is today, straight from my band.
> **Rested?** I slept `[6 hours]` against the `[8 h 45]` I needed, so: `[not rested]`.
> **Recovered?** My recovery score and HRV are `[right at my usual]`, so: `[recovered]`.
> Next to that is **Predicted readiness**: our model's guess of how ready I'll feel. It learns from *me*.
> Every morning check-in is a training example, and it's scored against just guessing my average,
> so the accuracy is real, not invented.
> And this is what **I said** this morning.
> Four separate views. We never blend them into one magic score, and missing data never counts as tired."

### 1:15–1:55 · The main moment: should I do it?
**Do:** scroll up to **What do you want to do today?** Click the box, type **45 min run after class**
(or your backup activity), press **Enter**. Wait 2–3 seconds for the card to fill in.

> "Now the core. I just type what I want to do…"

**Do:** point at the coloured verdict, then the **Rested? / Recovered?** boxes, then **Best time**, then the
moon line **Tonight: wind down … in bed by …**.

> "…and it says **`[Maybe, with caution]`**. And it tells me why: I'm short on sleep, my recovery is fine,
> and the model expects a middling day.
> It found the **best time** around my class, `[5:15 pm]`.
> And look at the bottom: **tonight's bedtime moved earlier**, because a hard run means I need about
> fifteen more minutes of sleep.
> This paragraph is written by Gemini, but the AI only *explains*. The decision is fixed rules on my own data."

### 1:55–2:05 · Easier version
**Do:** click **Use this** on the **Easier version** box. Wait for the verdict to turn green.

> "It also offers an easier version. One tap… and now it's a **yes**."

### 2:05–2:25 · Into the plan
**Do:** click **Add to my day**, then scroll down to **Your day**.

> "Add it, and it's in my day. My class never moves, my sleep never gets cut, and tonight
> I get a wind-down reminder. Tonight's evening check-in records whether I actually did it,
> and that feeds the model too."

### 2:25–2:40 · Close
**Do:** scroll back up to the top of Home.

> "So: Sensor Bio data in, decisions out. Whether to do it, when to do it, and when to sleep.
> Rules decide, the model personalises, and AI only explains. That's Pulse Plan. Thank you!"

### Optional, if you have 20 extra seconds (insert before the close)
**Do:** switch to the backup window → scroll to **How you're doing today** → point at **Predicted readiness**.

> "With two weeks of check-ins the model becomes personal. For this person, hours of sleep matter most,
> and its error is `[±0.4]` points versus `[±0.9]` for just guessing their average."

---

## Part 3: if the verdict on the day is different

| You see | Say instead (step 1:15) |
|---|---|
| **Yes, go for it** (and no time to switch) | "…and it says **yes, go for it**: I slept enough, I'm recovered, and the model agrees. Watch what happens if I ask for something harder." Then type **gym for an hour** and continue. |
| **Not today** | "…and it says **not today**: not rested *and* not recovered. Instead it suggests an easy walk." Then **Use this**. |
| No **Easier version** box (it was a yes) | Skip the 1:55 step; go straight to **Add to my day**. |

## Part 4: if something goes wrong

- **The card says it's "waking up" or "taking too long":** say *"the model server is waking up, one second"*
  and press **Try again**. If it fails again, switch to the backup window and do 1:15–2:25 there.
- **"There's no free slot left today":** it's too late in the day for that activity. Type **20 min yoga** instead,
  or use the backup window.
- **No AI paragraph:** carry on. The verdict, reasons and bedtime don't depend on it. Say the same line:
  *"the AI only explains; the decision is rules on my own data."*
- **Home tiles missing:** your band may not have synced today. Use the backup window for 0:40–1:15.

## Part 5: likely judge questions (one-line answers)

- **Is this medical advice?** No, it's a planning aid. The verdict is transparent rules on your own data, and every rule is written down in `docs/PLANNING_RULES.md`.
- **What does the model actually learn?** How *your* band numbers relate to how ready *you* say you feel. It's a Bayesian linear model that starts from sensible defaults, becomes personal after 5 check-ins, and reports its error against guessing your average.
- **Why not let the AI decide?** Decisions need to be explainable and repeatable. Gemini only rewrites the facts in plain words.
- **What data leaves the app?** Only numbers and a pseudonymous id (like `p07`). No names, no emails.
- **What's next?** More check-ins mean better personal models; weekly training-load planning; phone push reminders.
