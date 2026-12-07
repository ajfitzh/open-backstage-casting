import type { Metadata } from "next";
import StageMobilePreviewClient from "./StageMobilePreviewClient";

export const metadata: Metadata = {
  title: "Mobile Stage Preview — Open Backstage",
  description:
    "In-memory 3D stage used to check the blocking board on a phone-sized viewport. Nothing here is saved.",
};

export default function StageMobilePreviewPage() {
  return <StageMobilePreviewClient />;
}
