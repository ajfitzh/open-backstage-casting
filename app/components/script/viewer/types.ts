import type {
  CharacterCastAttributionMap,
  ShowScriptDocument,
} from "@/src/types/script";
import type { ScriptCueFlag } from "@/app/lib/script-cue-helpers";
import type { ScriptRevisionSnapshot } from "@/app/lib/script-revision-helpers";

export interface ScriptViewerClientProps {
  tenant?: string;
  showSlug?: string;
  productionId: number | null;
  productionTitle: string;
  script: ShowScriptDocument | null;
  fallbackDriveUrl: string;
  attributionMap: CharacterCastAttributionMap;
  assignedCharacterIds: string[];
  isStaff: boolean;
  initialCueFlags?: ScriptCueFlag[];
  initialRevisions?: ScriptRevisionSnapshot[];
}
