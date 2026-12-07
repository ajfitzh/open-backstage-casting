/**
 * Built-in public-domain MusicXML scores bundled directly into the server
 * output so `/api/shows/[slug]/music/[assetId]` never 404s in standalone
 * Docker or serverless environments when `src/data/scripts/music/*.template.musicxml`
 * is not traced onto the container filesystem.
 *
 * The Three Jolly Pigeons string is the same document written to
 * `three-jolly-pigeons.template.musicxml`.
 */
import { THREE_JOLLY_PIGEONS_MUSICXML } from "./three-jolly-pigeons-score.ts";

export const THREE_JOLLY_PIGEONS_PUBLIC_DOMAIN_XML = THREE_JOLLY_PIGEONS_MUSICXML;

export const PUBLIC_DOMAIN_MUSICXML_ASSETS: Readonly<Record<string, string>> = {
  "three-jolly-pigeons": THREE_JOLLY_PIGEONS_PUBLIC_DOMAIN_XML,
};
