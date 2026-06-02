import { headers } from "next/headers";
import { notFound } from "next/navigation";
import VideoStudioClient from "@/components/VideoStudioClient";
import { isLocalVideoStudioHost } from "@/lib/localOnly";

export default async function VideoStudioPage() {
  const headerList = await headers();
  if (!isLocalVideoStudioHost(headerList.get("x-forwarded-host") || headerList.get("host"))) {
    notFound();
  }

  return <VideoStudioClient />;
}
