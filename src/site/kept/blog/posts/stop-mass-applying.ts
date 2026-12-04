import { QUIET_DAYS, STAGE, stage } from "../../../product.ts"

export const post = {
  slug: "stop-mass-applying",
  category: "Search",
  title: "Stop mass applying",
  dek: "Fifty generic applications lose to five specific ones. Volume feels productive. Fit gets interviews.",
  moreDek: "Fifty generic applications lose to five specific ones.",
  date: "2026-10-07",
  cover: "fewer-applications",
  body: [
    {
      kind: "p",
      text: "A Sunday of fifty clicks feels like progress. The files are identical. The hiring manager can tell.",
    },
    {
      kind: "p",
      text: "Picture a Saturday in a dorm. You rename one CV for each company. By evening you are tired. None of the files name the buyer.",
    },
    {
      kind: "p",
      text: "A Shopee intern post, a bank trainee scheme, and a two-person agency do not want the same first paragraph. One CV for all three is a brochure.",
    },
    { kind: "h2", text: "Count the real hours" },
    {
      kind: "p",
      text: "Fifty applications is not one afternoon if you do them properly. It is a week of reading, rewriting, and follow-ups.",
    },
    {
      kind: "p",
      text: "Most of that week goes missing when you spray. You attach the same PDF and call it done. The other person still has to read it.",
    },
    {
      kind: "p",
      text: "Five jobs you understand will take less time than fifty you do not. They will also be the ones you can talk about on a call.",
    },
    { kind: "h2", text: "Pick five buyers" },
    {
      kind: "p",
      text: "Choose roles you can explain in one sentence. Who is the team, and what is late, broken, or missing?",
    },
    {
      kind: "p",
      text: "A Grab operations intern, a faculty lab assistant, and an agency account intern are three different buyers. Write that sentence before you touch the CV.",
    },
    {
      kind: "p",
      text: "If you cannot name the problem, you are not ready to apply. Save the link and come back after you can.",
    },
    { kind: "h2", text: "Write for one listing" },
    {
      kind: "p",
      text: "Open the post and mark the one outcome they repeat. Your summary should answer that, not your whole degree.",
    },
    {
      kind: "p",
      text: "Change the top of the CV for that job only. Leave the rest alone until the next one.",
    },
    {
      kind: "p",
      text: "Paste the link into Apply and the form fills in. You still write the note. The board does not send anything for you.",
    },
    { kind: "h2", text: "Leave a trail you can see" },
    {
      kind: "p",
      text: `Put those five on the Apply board, in ${stage(STAGE.maybe)}, before you hit submit. A job you can open beats a row in a spreadsheet you will not reread.`,
    },
    {
      kind: "p",
      text: "When you send it, move the card to Applied. If a date exists, put it on the card. That is the trail.",
    },
    {
      kind: "p",
      text: "Fifty tabs feel busy because they are open. Five cards feel serious because each one has a next step.",
    },
    {
      kind: "p",
      text: "The Apply calendar shows each deadline and interview on its day. A spreadsheet hides them until you remember to look.",
    },
    {
      kind: "p",
      text: `When a job goes quiet for ${QUIET_DAYS} days, opencv moves it to ${stage(STAGE.not_now)} for you. Hope is not a stage. A quiet job still costs attention.`,
    },
    {
      kind: "quote",
      text: "Volume feels busy. Fit gets the reply.",
    },
  ],
} as const
