# AI prompts

I used Claude Code for most of this project. I did not keep a transcript of the first session, so the
first section is a summary of what I asked, not a verbatim copy. The later sections are short prompts
I typed, taken from the session log, grouped by what I was trying to do. I have only included the ones
where something interesting happened.

## 1. The initial build

**Prompt (summarised):** one long specification: Next.js and Supabase clinic system; mandatory database
safeguards (exclusion constraint, append-only timeline, a single transition function, RLS, a list of
RPCs); security rules; routes; edge cases; deliverables; and a ten-phase build order.

**What came back:** migrations, functions, the app, seed script, tests, docs.

**What I had to correct**
- The spec's literal `UNIQUE(slot_id)` contradicted "cancel releases the slot". Changed it to a partial
  unique index (decision 2).
- The scaffold turned on experimental `cacheComponents`; I removed it and used Next 16's `proxy.ts`.
- The first alert-reappearance test was wrong: it dismissed "now" and then moved the start time. The
  test had to model a dismissal made earlier.
- A `unwrap<T>` helper typed its result as possibly null and broke callers. Replaced with
  `NonNullable` and a separate `unwrapMaybe`.

## 2. Getting it running on a real database

> run the supabase and make migration

It started the local stack and applied the migrations. The CLI refused at first because
`supabase/.temp/rest-version` pinned a PostgREST image tag that does not exist; the fix was to move that
cached file aside. When I then asked it to push to the hosted project it checked what was missing and
ran a dry run before the real push.

> run npm run seed

**Wrong result:** it failed twice. First because Node 20 has no WebSocket (needed
`--experimental-websocket`), then with "permission denied for table profiles". The cause was that the
hosted project does not grant `service_role` anything by default, unlike the local stack. I let it write
migration `0008`. I made it show me the diagnosis and the grants before pushing to a database it had
labelled "production".

## 3. UI work

> it's front seems simple, can we make it look premium, attractive and professional

Large restyle, mostly through the shared components and theme tokens. Dark mode and an accent change
followed in later prompts.

> on clicking book appointment dialog box moves extreme up, check for the things you haven't restyled

**Bug it introduced:** its dialog animation set `transform: translate(-50%, -50%)`, and Tailwind 4 already
centres the dialog with the separate `translate` property, so the two stacked. Fix: animate only opacity
and scale. I asked it to hunt for similar problems, and it found a clipped date field, a button that
overflowed its card and unreadable chart tooltips in dark mode. This time it measured the dialog's
position in a real browser instead of just reasoning about the CSS.

> i didn't like the color contrast when switching to dark mode can you give any other theme

> go for warm dark once, if it still looked bad we will change it

Two more palette attempts (slate blue, then warm brown with gold). Before I had settled on either, I
switched to a fixed palette and status colours that I pasted in (decision 12).

## 4. Bugs and tooling

> there is a problem if i am adding a booking for a person from front desk to anita mehta it is not
> visible in schedule of anita mehta

It queried as both users and showed the data was fine: the page only showed today. The fix was a
default-view change (decision 11), not a data fix.

I pasted GitHub's "push cannot contain secrets" error. It found `supabase/.temp/` had been committed,
untracked it, amended the unpushed commit and scanned the tracked files for other keys, and told me not
to use GitHub's "allow this secret" link.

## 5. Things the AI got wrong on its own

- It tried to restart the dev server with a blanket `taskkill` on every node process. The permission
  check refused it, and it went back to stopping only the process on port 3000.
- While editing `src/lib/status.ts` from a script it opened the file for writing before reading it and
  emptied it. Typecheck caught it straight away and it rewrote the file.
- Early on it guessed RPC parameter names while probing the live database and got 404s. I had it read the
  real function signatures and rerun.

## 6. How I used it

I read the diffs and ran the app myself. The decisions in `decisions.md` are the ones I could explain to
someone else; the places where I overrode or reversed it are marked there.
