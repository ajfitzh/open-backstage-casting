export type ScriptLicenseStatus = "pending" | "licensed" | "public_domain";

export type ScriptElementType =
  | "dialogue"
  | "lyric"
  | "stage_direction"
  | "musical_cue"
  | "transition"
  | "song"
  | "cue"
  | "vamp"
  | "underscore";

export interface ScriptCharacter {
  id: string;
  scriptName: string;
  badgeColor: string;
  blueprintRoleId?: number | string;
}

export type ScriptViewMode = "full" | "my_lines";

export type ScriptCharacterLookup = Pick<
  ScriptCharacter,
  "id" | "scriptName" | "badgeColor"
>;

export type ScriptCharacterLookupMap = ReadonlyMap<
  string,
  ScriptCharacterLookup
>;

export interface ScriptMusicPart {
  id: string;
  label: string;
  midiChannel?: number;
}

export interface ScriptMusicAttachment {
  assetId: string;
  title: string;
  defaultBpm: number;
  originalKey?: string;
  minTranspose?: number;
  maxTranspose?: number;
  parts?: ScriptMusicPart[];
  audioUrl?: string;
}

export interface ScriptElementPresentation {
  frontMatter?: boolean;
  tocNoise?: boolean;
}

export interface ScriptElement {
  id: string;
  type: ScriptElementType;
  text: string;
  characterIds?: string[];
  parenthetical?: string;
  pageNumber?: number;
  musicAttachment?: ScriptMusicAttachment;
  presentation?: ScriptElementPresentation;
}

export interface ScriptScene {
  id: string;
  act: number;
  sceneNumber: number;
  title: string;
  setting?: string;
  castCharacterIds?: string[];
  elements: ScriptElement[];
}

export interface ShowScriptDocument {
  schemaVersion: string;
  productionId: string;
  showTitle: string;
  licenseStatus: ScriptLicenseStatus;
  editionLabel?: string | null;
  contentHash?: string | null;
  fallbackDriveUrl?: string;
  characters: ScriptCharacter[];
  scenes: ScriptScene[];
}

export interface CastAttributionActor {
  personId?: number | string | null;
  actorName: string;
  avatar?: string | null;
  roleName: string;
}

export interface CharacterCastAttribution {
  characterId: string;
  scriptName: string;
  badgeColor: string;
  actors: CastAttributionActor[];
}

export type CharacterCastAttributionMap = Record<string, CharacterCastAttribution>;
