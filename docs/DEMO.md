# Live demo script (2–3 minutes)

**The one idea to land:** *"You type what you want to do. Pulse Plan uses your own band data and
check-ins to say yes, maybe or not today, finds the time, and moves your bedtime to match."*

## 10 minutes before

1. **Wake the model service.** Open the site and sign in. Loading Home wakes Render, which sleeps when
   idle and takes up to about 50 s to start. Wait until "How you're doing today" shows tiles.
2. **Tab 1: your account** (linked band). Do the **morning check-in** now so "You said" shows a number
   next to "Predicted". Add one fixed event in the Plan tab (e.g. a class 2–3:30 pm) so the timeline isn't empty.
3. **Tab 2: Explore with demo data** (open it in a private window so it doesn't sign you out). The demo
   athlete has 12 synthetic check-ins, so the model is in its *personal* stage and shows accuracy. Use this
   tab if your own account has few check-ins, or as a backup if anything misbehaves.
4. **Rehearse the activity once** in each tab. "45 min run after class" and "gym for an hour" usually give the
   most interesting answer (a caution with an easier version). Pick whichever gives a **caution** today,
   and say that one live. A second run of the same activity loads instantly (it's cached).
5. Browser zoom ~110%, notifications off, close other tabs.

## The run (≈ 2:30)

| Time | Show (click) | Say |
|---|---|---|
| **0:00–0:20** | Home, top of the page | "Wearables give you numbers, but not decisions. Pulse Plan is a **planner backed by your biometrics**. It turns Sensor Bio data into a plan for your day." |
| **0:20–0:45** | Hero: **In bed by** + open **Why this time?** | "It starts from the one fixed thing, when you have to wake up, and suggests how much sleep you need from your own last week of nights. You never have to guess a number." |
| **0:45–1:15** | Scroll to **How you're doing today** | "Here's today, from my band. **Rested?** compares last night's sleep with what I needed. **Recovered?** uses the recovery score, and HRV and resting heart rate against *my own* usual. **Predicted readiness** is a small model that learns from me: every morning check-in is a training example. (Point at the stage text.) It's measured against just guessing my average, so the accuracy is real, not invented. And **You said** is my own check-in. Four views, never blended into one magic score." |
| **1:15–2:05** | Scroll up to **What do you want to do today?** → type **45 min run after class** → Enter | "This is the core. I type what I want to do…" (pause on the card) "…and it answers: **Maybe, with caution**. It tells me why: I'm not fully rested, recovered is fine, and the model expects a middling day. It suggests an easier version, and here's the **best time** around my classes. And look at the bottom: **tonight's bedtime moved earlier**, because a hard run means I need about 15 more minutes of sleep." Tap **Use this**: "Take the easier version, and now it's a **yes**." |
| **2:05–2:20** | Click **Add to my day** → scroll to **Your day** | "One tap and it's in my plan. My classes never move and my sleep is never cut. Tonight I'll get a wind-down reminder." |
| **2:20–2:40** | (Optional) Tab 2, the demo athlete's **Predicted readiness** tile | "With two weeks of check-ins the model is personal. Here, hours of sleep matter most for this person, and it beats guessing their average." |
| **2:40–2:50** | Close | "Sensor Bio data in, decisions out: whether, when, and when to sleep. Rules decide, the model personalises, and AI only explains. Thanks!" |

## If something goes wrong

- **Advice card says "taking too long / waking up":** say *"the model server is waking up"*, press **Try again**,
  or switch to Tab 2. Opening the site early avoids this.
- **"No free slot left today":** it's late in the day. Type **20 min yoga** or say *"tomorrow morning"*, or use the demo tab.
- **Verdict is "Yes" when you wanted to show a caution:** try **gym for an hour** (vigorous, longer), or use the demo tab.
- **No AI paragraph:** fine. The verdict, reasons and bedtime don't depend on it. Say *"the AI only explains;
  the decision is rules on your own data."*

## Likely judge questions (one-line answers)

- **Is this medical advice?** No, it's a planning aid. The verdict is transparent rules on your own data, and every rule is in `docs/PLANNING_RULES.md`.
- **What does the model learn?** How *your* band numbers relate to how ready *you* say you feel. It's Bayesian linear regression with a starting prior; it gets personal after 5 check-ins and reports leave-one-out error vs your average.
- **Why not let the AI decide?** Decisions must be explainable and repeatable. Gemini only rewrites the facts in plain words.
- **Privacy?** Pseudonymous participant ids, names only for admins, the model service gets numbers only, and each account sees one band.
- **What's next?** More check-ins → better personal models; weekly load planning; push reminders on phones.
