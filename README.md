# Plus One: pooled hostel delivery on Instamart

Concept prototype for Swiggy Food for Thought 2.0. It's not an official Swiggy product, and all payments are simulated.

When someone in your hostel orders from Instamart, others in the hostel can add their own order to the same delivery. Carts are private, everyone pays for their own items, and one rider brings separate labelled bags, each collected with its own OTP. Group discounts unlock as more orders join. Swiggy funds them out of the rider trips it saves.

## Run it

**Demo mode (no setup):** open `index.html` in Chrome. Everything runs on built-in demo data and saves to the browser.

**Live Instamart data (Swiggy MCP):**
```
cd bridge
npm install
npm start                      # http://localhost:8787
```
1. Open http://localhost:8787/login and sign in with your Swiggy phone number and OTP.
2. You're sent straight to the prototype with **Live via MCP** already on.
3. To sign in again, stop the bridge, delete `bridge/.swiggy-auth.json`, run `npm start` and open /login.

Product search in the pool screen now hits `search_products` on `mcp.swiggy.com/im` at your saved Swiggy address. To pick a specific saved address, set `ADDRESS_HINT=hostel` before `npm start`. Visit http://localhost:8787/api/tools to see every Instamart tool and its inputs.

The bridge only reads (addresses and product search). It never places orders. Instamart MCP orders are COD and can't be cancelled, so keep it that way. Your Swiggy tokens are stored in `bridge/.swiggy-auth.json`, so don't commit that file.

## Demo script (about 3 minutes)

Reset first: Profile → Reset demo.

1. **Notification.** "Ishita is ordering from Instamart in Hostel 5" slides in. Tap it.
2. **Pool screen.** 4 orders so far, free delivery already unlocked, 1 more for 5% off. Point at the privacy note.
3. **Add items.** Add a few, or tap the mic and say "something spicy under 60".
4. **Review and pay.** Fees are struck out and the pool discount is shown. Pay (simulated). Toast: "Your join unlocked 5% off for everyone."
5. **Demo: end timer now.** The pool closes, then tracking starts: 1 rider and N bags, with yours highlighted.
6. **At the gate.** Your 4-digit OTP appears. Tap "rider scans OTP" to collect.
7. **Orders.** Total saved this month.
8. **Profile → Swiggy ops view.** Trips saved and net saving for Swiggy. Edit the cost per rider trip to the figure from your research.
9. **Orders → Leaderboard.** Hostels at COEP ranked by rider trips saved (Hostel 5 just moved up from your pool), and top hosts in Hostel 5.
10. Optional: **Home → Sunday Night Drop.** A scheduled pool for when the mess is closed: order by Sat 10 PM, one drop Sun 8 PM.
11. Optional: **Home → Start a pool** shows the host flow (5/10/15 min window, drop point, "if nobody joins, your order goes out as normal").

## Numbers to replace with your research

Every placeholder number is in the `CONFIG` block near the top of the script in `index.html`:
- `solo`: fees for a single small order (₹30 delivery and ₹10 handling below ₹199). Check them in-app at your hostel address and screenshot as evidence.
- `tiers`: discount tiers by pool size (3: free delivery, 5: 5% off, 8: 10% off).
- `ops`: today's counts, weekly pooled orders, discount per pooled order and cost per rider trip. Swap in your gate-count and survey data.
- `hostels`, `hosts`, `rewards`: leaderboard starting values and monthly rewards.
- `sunday`: Sunday Night Drop cut-off and delivery time.

After editing, use Profile → Reset demo (or clear the site's storage) so the new numbers load.

## Before you submit

- Keep the repo private and the video unlisted. The rules forbid public sharing without Swiggy's approval.
- Swiggy's GitHub manifest says third-party app development isn't currently permitted, while the Builders Club allows local development without approval. Present the bridge as a localhost proof that Plus One can sit on Swiggy's existing Instamart MCP, not as a shipped integration.
