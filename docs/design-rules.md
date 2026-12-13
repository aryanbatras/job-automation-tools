# Design rules

## Modes

- AI mode shows the chat and AI run choices: AI review and Auto apply.
- Manual mode hides the chat and shows manual run choices: Scrape and Find posts.
- A run dialog never offers a choice from the other mode.
- Choosing AI mode opens the chat. Choosing manual mode leaves it.
- Tools and Skills in the chat are on by default.
- The chat hides its run list until the person opens the Runs toggle.
- Manual mode has run buttons where the work happens: Jobs and Automation.

## Runs

- A run card shows a short description and a status. It does not print found, reviewed, or submitted counts.
- AI runs live in the chat: AI review, Auto apply, Stop, and Run again. The event list streams in place, inside the Runs toggle.
- A run page lists jobs with a contact email first, shows the email, and offers Copy all emails.
- A run list shows no relative time. The newest run is at the top.
- Use one quiet status style. Do not use green, yellow, or red tags.
- Do not show an Easy apply tag.
- A card holds an icon, a title, and an arrow. No note text.
- Negatives are a comma-separated text field. A post or job with a negative is dropped.

## Numbers

- Do not repeat a number that the page already states, and do not show a count that can be stale.
- Companies use a table with one Open column and one Applied column, not a label on every row.

## Mobile

- The dock shows six items: Jobs, Automation (or the chat button), Runs, Companies, Profile, Settings.
- Dock icons are large, and the dock has no top border.
- The chat opens as one centered, scrollable sheet above the dock. It does not overlap the dock.
