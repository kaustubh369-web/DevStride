# Product roadmap

## Free timetable release

The core flow is a duration, hours per day and an editable timetable. A weekday may contain more than one session. Class and exam routines also work on their own. Trackers have three tabs. Users can check off work, start a stopwatch, shift a task, save a quick note and explore a weekly report. A date reminder can be attached to a note. In-app reminders and optional browser push use the existing server. No new paid service is required.

## Current limits

- Each timetable covers 1–366 days, up to 750 definitions and 3,000 generated sessions. Split a repeating session crossing midnight into two. A single added task may run past midnight. Class schedules repeat weekly. Individual exam papers occur once.
- A draft is saved per account for new plans and separately per edited tracker. Advanced rules and student-facing file transfers are absent. Existing records remain stored. Recheck older schedules before replacing them with a new timetable.
- Completion counts eligible scheduled sessions. The timer stores whole active minutes. Browser push supports a device test, optional details, task actions and bounded follow-ups. Delivery, sound, persistence and the number of visible buttons depend on the device. Verify on physical Android and iOS devices before promising specific behaviour.
- Check mobile device permissions, timezone changes, server load and backup restoration before widening the audience. Test with synthetic data.

## Deferred until owner approval

A future Pro experience may generate a roadmap PDF and turn it into a draft schedule. Keep file processing, AI providers, checkout and billing off pending a separate privacy, cost and usability decision. No automatic launch date is set.

## Before a hosted beta

- Recheck free host limits and the selected region before expanding the beta. Use HTTPS, secure cookies, restricted app and migration roles and protected secrets. Configure trusted proxy handling, shared rate limits and a real verification and recovery channel.
- Run Compose and CI in the target environment, validate migrations and restoration, monitor latency and worker lag under mixed read/write and login traffic, and review privacy and retention requirements. Run manual keyboard, screen-reader and device checks.
- Invite a small group only with approval. Collect feedback on missed reminders, ease of setup and repeated usage. No users, revenue or commercial readiness are claimed.

## Future integrations

Decide packages and prices after validation. Choose a regional provider, use hosted checkout and portal, verify signatures against the raw request using its SDK, handle retries and out-of-order events and reconcile provider state. Use sandbox-only tests first. Require approval for live billing.

For AI, request consent, cap cost and usage, minimize the input, validate the returned Plan and run the ordinary preview. Keep final creation under user control. Never send private notes or export data automatically.
