import { redirect } from "next/navigation";
/** Old address; the tab is now called Home. */
export default function TodayRedirect() {
  redirect("/home");
}
