import type { Metadata } from "next";
import { notFound } from "next/navigation";
import StageMobilePreviewClient from "./StageMobilePreviewClient";

export const metadata: Metadata = {
  title: "Mobile Stage Preview — Open Backstage",
  description:
    "In-memory 3D stage used to check the blocking board on a phone-sized viewport. Nothing here is saved.",
};

export default function StageMobilePreviewPage() {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ENABLE_DEMO_HARNESSES !== "true"
  ) {
    notFound();
  }
  return <StageMobilePreviewClient />;
}
