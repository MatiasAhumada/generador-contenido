import { notFound } from "next/navigation";
import { jobSchema } from "@/components/studio/api";
import { JobDetail } from "@/components/studio/job-monitor";
import { jobId, jobPayload, viewJob } from "@/server/domain/job";
import { jobInfo } from "@/server/services/job.service";
import { pageResource, requirePageSession } from "@/server/services/page-session";

export const metadata = { title: "Trabajo" };

export default async function JobPage({ params }: PageProps<"/trabajo/[tid]">) {
  const id = jobId.safeParse((await params).tid);
  if (!id.success) notFound();
  const { studioId } = await requirePageSession(`/trabajo/${id.data}`);
  const job = await pageResource(() => jobInfo(studioId, id.data));
  return <JobDetail job={jobSchema.parse(viewJob(job))} projectName={jobPayload.parse(job.payload).title} />;
}
