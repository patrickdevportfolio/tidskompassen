import { WorklogApp } from "@/components/worklog-app";
import { isDevelopmentAuthBypassed } from "@/lib/auth";

export default function Home() {
  return <WorklogApp developmentMode={isDevelopmentAuthBypassed()} />;
}
