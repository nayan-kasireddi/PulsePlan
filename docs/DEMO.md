# Live demo: exact steps and script (≈ 2:45)

**The one idea to land:** you type what you want to do, and Pulse Plan uses your band data and
check-ins to say **yes / maybe / not today**, explains why, finds the time, and moves your bedtime.

The walkthrough uses two **synthetic** (made-up, clearly labelled) people so the result is the same
every time: someone who slept 4 hours, and someone well rested. Words in **bold** are the exact
buttons and labels on screen.

| Person | Last night | Body | What you'll show |
|---|---|---|---|
| **Short on sleep** | 4 h 05 min | HRV −21 %, resting heart rate +15 %, recovery 34/100 | walk = **Yes**, easy jog = **Maybe, with caution**, 2 h heavy lifting = **Not today** |
| **Well rested** | 8 h 15 min | HRV +4 %, resting heart rate normal, recovery 86/100 | 1 h gym = **Yes**; gym straight after a run = **caution: heart rate still up** |

---

## Part 1: setup (before you're called up)

1. Open the site. On the sign-in page choose **Explore with demo data** → **Skip intro** → click through
   setup → **Open my day**.
2. Go to **Settings** → **Data source** → **Demo people** → click **Short on sleep** (it shows **In use**).
3. Go to **Home** and **reload** once. This wakes the model server, which can take up to ~50 s.
   Wait until **How you're doing today** shows **Not rested** and **Not recovered**.
4. Rehearse once: type **30 min walk**, **20 min easy jog**, **2 hours heavy lifting** (one at a time, close each
   card with **×**, don't add them). Then close every card.
5. Browser zoom about 110 %, notifications off, other tabs closed. Scroll to the top of Home.

> The demo people are private to your browser. Anything you add to their day stays in your browser only.
> To reset, sign out and choose **Explore with demo data** again.

---

## Part 2: the script

### 0:00–0:20 · The hook
**Do:** top of Home.

> "Hi, we're Pulse Plan, a planner backed by your biometrics.
> Wearables like Sensor Bio give you great numbers: sleep, HRV, resting heart rate.
> But the question you actually have is: *should I train today, and when should I go to bed after it?*
> Pulse Plan answers that. For this demo we're using a made-up person who only slept four hours."

### 0:20–0:50 · How they're doing
**Do:** scroll to **How you're doing today**. Point at **Rested?**, then **Recovered?**.

> "**Rested?** No: four hours of sleep against the eight and three-quarter hours they need.
> **Recovered?** No. Their HRV is 21 % below their own usual and their resting heart rate is 15 % above it.
> In plain words: their body is still under strain. Pulse Plan always compares you with *your own* last week,
> never with other people, and if data is missing it says so instead of guessing."

### 0:50–1:10 · A walk is fine
**Do:** scroll up to **What do you want to do today?** Type **30 min walk**, press **Enter**, point at the verdict
and the **Why you can** box.

> "So what can they do? A thirty-minute walk: **Yes, go for it**. Light activity is easy on the body and even
> helps recovery. It still lists what to keep in mind."

**Do:** close the card with **×**.

### 1:10–1:30 · An easy jog: careful
**Do:** type **20 min easy jog**, **Enter**. Point at **Maybe, with caution** and **Why to be careful**.

> "An easy jog: **Maybe, with caution**. Short and easy is in its favour, but they're short on sleep and their
> heart rate is up, so it suggests keeping it light."

**Do:** close the card.

### 1:30–2:05 · Heavy lifting: not today (the main moment)
**Do:** type **2 hours heavy lifting**, **Enter**. Point at **Not today**, then each line of **Why not**, then
**Do this instead**, then **If you still do it, your recovery plan**.

> "Two hours of heavy lifting: **Not today**. And it tells you exactly why: four hours of sleep, a body that
> hasn't recovered, a resting heart rate fifteen percent above normal, a long hard session, and it would
> end close to wind-down.
> Instead it suggests a light thirty-minute session.
> And if they do it anyway, here's the recovery plan: bed thirty minutes earlier tonight, with more sleep.
> The AI paragraph explains it in plain words, but the decision is fixed rules on their own data."

**Do:** click **Use this** on **Do this instead**. The verdict turns green. Click **Add to my day**.

> "One tap for the alternative, and it's in their day."

### 2:05–2:35 · Same activity, rested person
**Do:** **Settings** → **Demo people** → **Well rested**. Back to **Home**. Type **gym 1 hour**, **Enter**.

> "Now the same kind of workout for someone who slept eight hours and has recovered: **Yes, go for it**,
> with the reasons in its favour."

**Optional (if time):** add a **45 min run** first (**Add to my day**), then ask for **gym 1 hour**:

> "And heart rate matters during the day too: right after a run your heart rate is still up, so a gym session
> fifteen minutes later gets a caution."

### 2:35–2:45 · Close
> "So: Sensor Bio data in, clear decisions out. Whether to do it, why, when, and when to sleep.
> Rules decide, the model learns from your check-ins, and AI only explains. That's Pulse Plan. Thank you!"

---

## Part 3: if something goes wrong

- **"Waking up" / "taking too long":** say *"the model server is waking up, one second"* and press **Try again**.
- **No AI paragraph:** carry on. Verdict, reasons and bedtime don't depend on it.
- **"No free slot left today":** it's late in the day. Type a shorter activity (e.g. **20 min walk**).
- **Wrong person shown:** check **Settings → Data source**: the person in use says **In use**.

## Part 4: likely judge questions (one-line answers)

- **Is this real data?** The demo people are synthetic so the demo is repeatable. Real participants link their own
  Sensor Bio band with a one-time code and see only their own data.
- **How does heart rate count?** Sensor Bio gives one resting heart rate per night. We compare it with your own
  usual, and we also look at workouts earlier in your day: heart rate stays up for a while after a run.
- **Is this medical advice?** No. It's a planning aid; every rule is written down and tested.
- **What does the model learn?** How your band numbers relate to how ready *you* say you feel each morning.
  It starts from sensible defaults, becomes personal after 5 check-ins, and reports its error against
  guessing your average.
- **Why not let the AI decide?** Decisions need to be explainable and repeatable. Gemini only explains them.
- **What data leaves the app?** Only numbers and a pseudonymous id (like `p07`). No names, no emails.
