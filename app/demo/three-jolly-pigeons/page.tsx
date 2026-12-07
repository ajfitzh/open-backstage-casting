import type { Metadata } from "next";
import ThreeJollyPigeonsDemoClient from "./ThreeJollyPigeonsDemoClient";

export const metadata: Metadata = {
  title: "The Three Jolly Pigeons — 3D Choreography Demo | Open Backstage",
  description:
    "Interactive 8-measure 3D stage choreography and synced 120 BPM MusicXML demo for She Stoops to Conquer (Act I, Scene 2).",
};

export default function ThreeJollyPigeonsPublicDemoPage() {
  return <ThreeJollyPigeonsDemoClient />;
}
