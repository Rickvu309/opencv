import { t } from "@lingui/core/macro"
import { useState } from "react"
import type { Job } from "../../../domain/apply/job.ts"
import type { Clock } from "../../../domain/time.ts"
import { JOB_PAGE, dateTile, longWeekdayDate, monthDay } from "../../i18n/apply.ts"
import {
  AddBand,
  BandForm,
  EventBand,
  Field,
  formDate,
  formText,
  useAskAboutJob,
} from "./interview-block.tsx"
import type { SendJob } from "./job-detail.tsx"

/** W5.17: the reply-by date and the offer's terms, and the form to set them. */
export function OfferBlock({ job, clock, send }: { job: Job; clock: Clock; send: SendJob }) {
  const [editing, setEditing] = useState(false)
  const ask = useAskAboutJob()

  if (editing) {
    return (
      <BandForm
        onCancel={() => setEditing(false)}
        onSubmit={(data) => {
          setEditing(false)
          void send("job.setOffer", {
            replyBy: formDate(data, "replyBy"),
            terms: formText(data, "terms"),
            startsOn: formDate(data, "startsOn"),
          })
        }}
      >
        <Field
          label={JOB_PAGE.replyBy}
          name="replyBy"
          type="date"
          defaultValue={job.replyBy ?? ""}
        />
        <Field
          label={JOB_PAGE.startsOn}
          name="startsOn"
          type="date"
          defaultValue={job.offerStartsOn ?? ""}
        />
        <Field
          label={JOB_PAGE.offerTerms}
          name="terms"
          maxLength={300}
          placeholder={JOB_PAGE.offerTermsPlaceholder}
          defaultValue={job.offerTerms ?? ""}
          wide
        />
      </BandForm>
    )
  }

  if (!job.replyBy) return <AddBand label={JOB_PAGE.addOffer} onClick={() => setEditing(true)} />
  return (
    <EventBand
      tile={dateTile(job.replyBy, "month")}
      title={t`Reply by ${longWeekdayDate(job.replyBy, clock.today)}`}
      detail={[
        job.offerTerms,
        job.offerStartsOn && `starts ${monthDay(job.offerStartsOn, clock.today)}`,
      ]
        .filter(Boolean)
        .join(" · ")}
      coach={JOB_PAGE.draftReply}
      onCoach={() => void ask(job, JOB_PAGE.replyMessage(job))}
      onEdit={() => setEditing(true)}
      editLabel={JOB_PAGE.editOffer}
    />
  )
}
